import { randomBytes } from "node:crypto";
import { get as blobGet, list as blobList, put as blobPut } from "@vercel/blob";
import type {
  AdminAuditLog,
  FraudStats,
  Group,
  LeaderboardEntry,
  LeaderboardResponse,
  SyncWarning,
} from "@/lib/types";
import {
  escapeHtml,
  getServerConfig,
  maskMssv,
  normalizeFullName,
  normalizeMssv,
  parseRegistrationSheetCsv,
  type ParsedSheetResult,
} from "./core";

interface StoredSettings {
  votingOpen: boolean;
  hideResults: boolean;
  lastSyncedAt: string | null;
  lastSyncWarnings: SyncWarning[];
  updatedAt: string;
}

interface GroupOverride {
  topic?: string;
  topicOverridden?: boolean;
  description?: string;
  demoUrl?: string;
}

interface StoredVote {
  id: number;
  mssvNormalized: string;
  voterGroupId: string;
  targetGroupId: string;
  receiptCode: string;
  createdAt: string;
}

interface StoredAudit extends Omit<AdminAuditLog, "targetTeamName"> {
  sortKey: number;
}

// Memory fallback when BLOB_READ_WRITE_TOKEN is not configured
const memStore = new Map<string, string>();

function useBlobStorage(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

async function readJson<T>(pathname: string): Promise<T | null> {
  if (!useBlobStorage()) {
    const raw = memStore.get(pathname);
    return raw ? (JSON.parse(raw) as T) : null;
  }
  try {
    const res = await blobGet(pathname, { access: "private", useCache: false });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function writeJsonOverwrite(pathname: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  if (!useBlobStorage()) {
    memStore.set(pathname, body);
    return;
  }
  await blobPut(pathname, body, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

/**
 * Atomic create-only write (uses Vercel Blob allowOverwrite: false -> If-None-Match: *).
 * Returns false if the pathname already exists (race-condition safe across serverless instances!).
 */
async function writeJsonCreateOnly(pathname: string, value: unknown): Promise<boolean> {
  const body = JSON.stringify(value);
  if (!useBlobStorage()) {
    if (memStore.has(pathname)) return false;
    memStore.set(pathname, body);
    return true;
  }
  try {
    await blobPut(pathname, body, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: "application/json",
    });
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/already exists|precondition|412|409/i.test(msg)) {
      return false;
    }
    throw err;
  }
}

async function listJsonByPrefix<T extends object>(prefix: string): Promise<T[]> {
  if (!useBlobStorage()) {
    const items: T[] = [];
    for (const [k, v] of memStore.entries()) {
      if (k.startsWith(prefix)) {
        items.push(JSON.parse(v) as T);
      }
    }
    return items;
  }
  const pathnames: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await blobList({ prefix, cursor, limit: 1000 });
    for (const b of page.blobs) {
      pathnames.push(b.pathname);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  const items: T[] = [];
  const results = await Promise.all(pathnames.map((p) => readJson<T>(p)));
  for (const r of results) {
    if (r !== null) {
      items.push(r);
    }
  }
  return items;
}

const SETTINGS_PATH = "state/settings.json";
const OVERRIDES_PATH = "state/overrides.json";
const SHEET_CACHE_PATH = "state/sheet-cache.json";

const DEFAULT_SETTINGS: StoredSettings = {
  votingOpen: true,
  hideResults: false,
  lastSyncedAt: null,
  lastSyncWarnings: [],
  updatedAt: new Date().toISOString(),
};

export async function getSettings(): Promise<StoredSettings> {
  const existing = await readJson<StoredSettings>(SETTINGS_PATH);
  return existing ?? { ...DEFAULT_SETTINGS };
}

export async function updateSettings(patch: {
  votingOpen?: boolean;
  hideResults?: boolean;
}): Promise<StoredSettings> {
  const current = await getSettings();
  const next: StoredSettings = {
    ...current,
    votingOpen: patch.votingOpen ?? current.votingOpen,
    hideResults: patch.hideResults ?? current.hideResults,
    updatedAt: new Date().toISOString(),
  };
  await writeJsonOverwrite(SETTINGS_PATH, next);
  return next;
}

export async function getOverrides(): Promise<Record<string, GroupOverride>> {
  return (await readJson<Record<string, GroupOverride>>(OVERRIDES_PATH)) ?? {};
}

export async function syncSheetNow(): Promise<{
  syncedAt: string;
  groupCount: number;
  totalMembers: number;
  totalEligibleVoters: number;
  warnings: SyncWarning[];
}> {
  const cfg = getServerConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  let csvText: string;
  try {
    const res = await fetch(cfg.googleSheetCsvUrl, {
      signal: controller.signal,
      cache: "no-store",
      headers: {
        "User-Agent": "AI-Modern-Voting-Vercel-Sync/1.0",
        Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8",
      },
    });
    if (!res.ok) throw new Error(`Google Sheet trả về HTTP ${res.status}`);
    csvText = await res.text();
  } finally {
    clearTimeout(timer);
  }

  const parsed = parseRegistrationSheetCsv(csvText);
  const now = new Date().toISOString();
  await writeJsonOverwrite(SHEET_CACHE_PATH, parsed);

  const settings = await getSettings();
  await writeJsonOverwrite(SETTINGS_PATH, {
    ...settings,
    lastSyncedAt: now,
    lastSyncWarnings: parsed.warnings,
    updatedAt: now,
  });

  return {
    syncedAt: now,
    groupCount: parsed.groups.length,
    totalMembers: parsed.totalMembers,
    totalEligibleVoters: parsed.totalEligibleVoters,
    warnings: parsed.warnings,
  };
}

export async function ensureSheetRoster(): Promise<ParsedSheetResult> {
  const cached = await readJson<ParsedSheetResult>(SHEET_CACHE_PATH);
  if (cached && cached.groups.length > 0) return cached;
  await syncSheetNow();
  const fresh = await readJson<ParsedSheetResult>(SHEET_CACHE_PATH);
  return fresh ?? { groups: [], totalMembers: 0, totalEligibleVoters: 0, warnings: [] };
}

export async function recordAudit(input: {
  eventType: string;
  outcome: "SUCCESS" | "REJECTED";
  errorCode?: string;
  mssvRaw?: string;
  fullNameInput?: string;
  targetGroupId?: string | null;
  receiptCode?: string;
  ipHash: string;
  userAgent: string;
}): Promise<void> {
  const nowMs = Date.now();
  const mssvRaw = input.mssvRaw ? normalizeMssv(input.mssvRaw) : "";
  const id = Number(`${nowMs % 1_000_000_000}`);
  const entry: StoredAudit = {
    id,
    sortKey: nowMs,
    eventType: input.eventType,
    outcome: input.outcome,
    errorCode: input.errorCode ?? "",
    mssvMasked: mssvRaw ? maskMssv(mssvRaw) : "",
    mssvRaw,
    fullNameInput: input.fullNameInput ?? "",
    targetGroupId: input.targetGroupId ?? null,
    receiptCode: input.receiptCode ?? "",
    ipHash: input.ipHash,
    userAgent: input.userAgent.slice(0, 240),
    createdAt: new Date(nowMs).toISOString(),
  };
  const key = `audit/${String(nowMs).padStart(15, "0")}-${randomBytes(3).toString("hex")}.json`;
  await writeJsonCreateOnly(key, entry);
}

export async function getAllVotes(): Promise<StoredVote[]> {
  return listJsonByPrefix<StoredVote>("votes/");
}

export async function buildGroupsAndStats(includeVotes: boolean): Promise<{
  settings: StoredSettings;
  stats: {
    totalGroups: number;
    totalMembers: number;
    totalEligibleVoters: number;
    totalVotes: number;
    participationRate: number;
  };
  groups: Group[];
}> {
  const [roster, settings, overrides, votes] = await Promise.all([
    ensureSheetRoster(),
    getSettings(),
    getOverrides(),
    getAllVotes(),
  ]);

  const voteCounts = new Map<string, number>();
  for (const v of votes) {
    voteCounts.set(v.targetGroupId, (voteCounts.get(v.targetGroupId) ?? 0) + 1);
  }

  const reveal = includeVotes || !settings.hideResults;
  const groups: Group[] = roster.groups.map((g) => {
    const ov = overrides[g.id];
    return {
      id: g.id,
      blockName: g.blockName,
      sortOrder: g.sortOrder,
      teamName: g.teamName,
      topic: ov?.topicOverridden ? ov.topic ?? "" : g.topic || ov?.topic || "",
      description: ov?.description ?? "",
      demoUrl: ov?.demoUrl ?? "",
      members: g.members.map((m) => ({
        id: m.id,
        slotLabel: m.slotLabel,
        fullName: m.fullName,
        hasMssv: Boolean(m.mssv),
        isEligibleVoter: m.isEligibleVoter,
      })),
      voteCount: reveal ? (voteCounts.get(g.id) ?? 0) : null,
    };
  });

  const totalVotes = votes.length;
  const participationRate =
    roster.totalEligibleVoters > 0
      ? Math.round((totalVotes / roster.totalEligibleVoters) * 1000) / 10
      : 0;

  return {
    settings,
    stats: {
      totalGroups: groups.length,
      totalMembers: roster.totalMembers,
      totalEligibleVoters: roster.totalEligibleVoters,
      totalVotes,
      participationRate,
    },
    groups,
  };
}

export async function updateGroupOverride(
  groupId: string,
  patch: { demoUrl?: string; topic?: string; description?: string }
): Promise<Group | null> {
  const roster = await ensureSheetRoster();
  if (!roster.groups.some((g) => g.id === groupId)) return null;

  const overrides = await getOverrides();
  const prev = overrides[groupId] ?? {};
  overrides[groupId] = {
    topic: patch.topic !== undefined ? patch.topic.trim() : prev.topic,
    topicOverridden: patch.topic !== undefined ? true : prev.topicOverridden,
    description: patch.description !== undefined ? patch.description.trim() : prev.description,
    demoUrl: patch.demoUrl !== undefined ? patch.demoUrl.trim() : prev.demoUrl,
  };
  await writeJsonOverwrite(OVERRIDES_PATH, overrides);

  const { groups } = await buildGroupsAndStats(true);
  return groups.find((g) => g.id === groupId) ?? null;
}

export async function verifyVoter(
  fullNameInput: string,
  mssvInput: string,
  ctx: { ipHash: string; userAgent: string }
) {
  const roster = await ensureSheetRoster();
  const nameNorm = normalizeFullName(fullNameInput);
  const mssvNorm = normalizeMssv(mssvInput);

  let matchedGroup: (typeof roster.groups)[number] | null = null;
  let matchedMember: (typeof roster.groups)[number]["members"][number] | null = null;

  for (const g of roster.groups) {
    const m = g.members.find((x) => x.isEligibleVoter && x.mssvNormalized === mssvNorm);
    if (m) {
      matchedGroup = g;
      matchedMember = m;
      break;
    }
  }

  if (!matchedGroup || !matchedMember || matchedMember.fullNameNormalized !== nameNorm) {
    await recordAudit({
      eventType: "VOTER_VERIFY",
      outcome: "REJECTED",
      errorCode: "VOTER_NOT_FOUND",
      mssvRaw: mssvInput,
      fullNameInput,
      ipHash: ctx.ipHash,
      userAgent: ctx.userAgent,
    });
    return {
      ok: false as const,
      status: 403 as const,
      code: "VOTER_NOT_FOUND" as const,
      message:
        "Không tìm thấy cặp (Họ và tên, MSSV) khớp trong danh sách đăng ký. Vui lòng kiểm tra lại chính tả có dấu và mã sinh viên.",
    };
  }

  const existingVote = await readJson<StoredVote>(`votes/${mssvNorm}.json`);
  const votedGroup = existingVote
    ? roster.groups.find((g) => g.id === existingVote.targetGroupId) ?? null
    : null;

  return {
    ok: true as const,
    fullName: matchedMember.fullName,
    mssv: mssvNorm,
    mssvMasked: maskMssv(mssvNorm),
    groupId: matchedGroup.id,
    blockName: matchedGroup.blockName,
    teamName: matchedGroup.teamName,
    alreadyVoted: Boolean(existingVote),
    votedGroupId: existingVote?.targetGroupId ?? null,
    votedTeamName: votedGroup?.teamName ?? null,
    receiptCode: existingVote?.receiptCode ?? null,
    votedAt: existingVote?.createdAt ?? null,
  };
}

export async function castVote(
  fullNameInput: string,
  mssvInput: string,
  targetGroupId: string,
  ctx: { ipHash: string; userAgent: string }
) {
  const [settings, roster] = await Promise.all([getSettings(), ensureSheetRoster()]);
  if (!settings.votingOpen) {
    await recordAudit({
      eventType: "VOTE_CAST",
      outcome: "REJECTED",
      errorCode: "VOTING_CLOSED",
      mssvRaw: mssvInput,
      fullNameInput,
      targetGroupId,
      ipHash: ctx.ipHash,
      userAgent: ctx.userAgent,
    });
    return {
      ok: false as const,
      status: 403 as const,
      code: "VOTING_CLOSED" as const,
      message: "Cổng bình chọn hiện đang đóng. Vui lòng chờ Ban tổ chức mở cổng.",
    };
  }

  const targetGroup = roster.groups.find((g) => g.id === targetGroupId);
  if (!targetGroup) {
    await recordAudit({
      eventType: "VOTE_CAST",
      outcome: "REJECTED",
      errorCode: "TARGET_GROUP_NOT_FOUND",
      mssvRaw: mssvInput,
      fullNameInput,
      targetGroupId,
      ipHash: ctx.ipHash,
      userAgent: ctx.userAgent,
    });
    return {
      ok: false as const,
      status: 404 as const,
      code: "TARGET_GROUP_NOT_FOUND" as const,
      message: "Nhóm bạn chọn không tồn tại hoặc không còn dự thi.",
    };
  }

  const nameNorm = normalizeFullName(fullNameInput);
  const mssvNorm = normalizeMssv(mssvInput);

  let voterGroup: (typeof roster.groups)[number] | null = null;
  let voterMember: (typeof roster.groups)[number]["members"][number] | null = null;
  for (const g of roster.groups) {
    const m = g.members.find((x) => x.isEligibleVoter && x.mssvNormalized === mssvNorm);
    if (m) {
      voterGroup = g;
      voterMember = m;
      break;
    }
  }

  if (!voterGroup || !voterMember || voterMember.fullNameNormalized !== nameNorm) {
    await recordAudit({
      eventType: "VOTE_CAST",
      outcome: "REJECTED",
      errorCode: "VOTER_NOT_FOUND",
      mssvRaw: mssvInput,
      fullNameInput,
      targetGroupId,
      ipHash: ctx.ipHash,
      userAgent: ctx.userAgent,
    });
    return {
      ok: false as const,
      status: 403 as const,
      code: "VOTER_NOT_FOUND" as const,
      message: "Không khớp cặp (Họ và tên, MSSV) trong danh sách đăng ký. Phiếu bầu bị từ chối.",
    };
  }

  // Anti-Self-Vote strictly computed on server
  if (voterGroup.id === targetGroup.id) {
    await recordAudit({
      eventType: "VOTE_CAST",
      outcome: "REJECTED",
      errorCode: "SELF_VOTE_FORBIDDEN",
      mssvRaw: mssvNorm,
      fullNameInput: voterMember.fullName,
      targetGroupId: targetGroup.id,
      ipHash: ctx.ipHash,
      userAgent: ctx.userAgent,
    });
    return {
      ok: false as const,
      status: 403 as const,
      code: "SELF_VOTE_FORBIDDEN" as const,
      message: "Không thể tự bình chọn cho chính nhóm của bạn.",
    };
  }

  // Atomic create-only vote blob (prevents duplicate votes & parallel race conditions!)
  const now = new Date().toISOString();
  const receiptCode = `ATC-${randomBytes(4).toString("hex").toUpperCase()}`;
  const voteRecord: StoredVote = {
    id: Date.now() % 1_000_000_000,
    mssvNormalized: mssvNorm,
    voterGroupId: voterGroup.id,
    targetGroupId: targetGroup.id,
    receiptCode,
    createdAt: now,
  };

  const created = await writeJsonCreateOnly(`votes/${mssvNorm}.json`, voteRecord);
  if (!created) {
    const prev = await readJson<StoredVote>(`votes/${mssvNorm}.json`);
    const prevGroup = prev ? roster.groups.find((g) => g.id === prev.targetGroupId) : undefined;
    await recordAudit({
      eventType: "VOTE_CAST",
      outcome: "REJECTED",
      errorCode: "ALREADY_VOTED",
      mssvRaw: mssvNorm,
      fullNameInput: voterMember.fullName,
      targetGroupId: targetGroup.id,
      ipHash: ctx.ipHash,
      userAgent: ctx.userAgent,
    });
    return {
      ok: false as const,
      status: 409 as const,
      code: "ALREADY_VOTED" as const,
      message: `MSSV ${mssvNorm} đã bình chọn trước đó. Mỗi sinh viên chỉ được bầu duy nhất 1 lần.`,
      votedAt: prev?.createdAt,
      votedTeamName: prevGroup?.teamName,
    };
  }

  await recordAudit({
    eventType: "VOTE_CAST",
    outcome: "SUCCESS",
    mssvRaw: mssvNorm,
    fullNameInput: voterMember.fullName,
    targetGroupId: targetGroup.id,
    receiptCode,
    ipHash: ctx.ipHash,
    userAgent: ctx.userAgent,
  });

  return {
    ok: true as const,
    voteId: voteRecord.id,
    receiptCode,
    mssvMasked: maskMssv(mssvNorm),
    voterGroupId: voterGroup.id,
    targetGroupId: targetGroup.id,
    targetTeamName: targetGroup.teamName,
    targetBlockName: targetGroup.blockName,
    createdAt: now,
  };
}

export async function getAdminAuditLogs(filter?: {
  outcome?: string;
  errorCode?: string;
  limit?: number;
}): Promise<{ logs: AdminAuditLog[]; fraudStats: FraudStats }> {
  const [rawLogs, roster] = await Promise.all([
    listJsonByPrefix<StoredAudit>("audit/"),
    ensureSheetRoster(),
  ]);
  const teamNames = new Map(roster.groups.map((g) => [g.id, g.teamName]));

  const byErrorCode = {
    VOTER_NOT_FOUND: 0,
    SELF_VOTE_FORBIDDEN: 0,
    ALREADY_VOTED: 0,
    VOTING_CLOSED: 0,
    RATE_LIMITED: 0,
  };
  let totalBlocked = 0;

  for (const l of rawLogs) {
    if (l.outcome === "REJECTED") {
      totalBlocked += 1;
      if (l.errorCode in byErrorCode) {
        byErrorCode[l.errorCode as keyof typeof byErrorCode] += 1;
      }
    }
  }

  const sorted = rawLogs
    .filter((l) => {
      if (filter?.outcome && l.outcome !== filter.outcome) return false;
      if (filter?.errorCode && l.errorCode !== filter.errorCode) return false;
      return true;
    })
    .sort((a, b) => b.sortKey - a.sortKey)
    .slice(0, Math.min(Math.max(filter?.limit ?? 150, 1), 500));

  return {
    logs: sorted.map((l) => ({
      id: l.id,
      eventType: l.eventType,
      outcome: l.outcome,
      errorCode: l.errorCode,
      mssvMasked: l.mssvMasked,
      mssvRaw: l.mssvRaw,
      fullNameInput: l.fullNameInput,
      targetGroupId: l.targetGroupId,
      targetTeamName: l.targetGroupId ? (teamNames.get(l.targetGroupId) ?? null) : null,
      receiptCode: l.receiptCode,
      ipHash: l.ipHash,
      userAgent: l.userAgent,
      createdAt: l.createdAt,
    })),
    fraudStats: { totalBlocked, byErrorCode },
  };
}

export async function buildLeaderboard(isAdminView: boolean): Promise<LeaderboardResponse> {
  const [{ settings, stats, groups }, auditRes] = await Promise.all([
    buildGroupsAndStats(true),
    getAdminAuditLogs({ outcome: "SUCCESS", limit: 30 }),
  ]);

  const hidden = settings.hideResults && !isAdminView;
  const sorted = [...groups].sort((a, b) => {
    if (hidden) return a.sortOrder - b.sortOrder;
    const diff = (b.voteCount ?? 0) - (a.voteCount ?? 0);
    return diff !== 0 ? diff : a.sortOrder - b.sortOrder;
  });

  const entries: LeaderboardEntry[] = sorted.map((g, idx) => {
    if (hidden) {
      return {
        rank: null,
        groupId: g.id,
        blockName: g.blockName,
        teamName: g.teamName,
        topic: g.topic,
        demoUrl: g.demoUrl,
        memberCount: g.members.length,
        voteCount: null,
        percentage: null,
      };
    }
    const count = g.voteCount ?? 0;
    const pct = stats.totalVotes > 0 ? Math.round((count / stats.totalVotes) * 1000) / 10 : 0;
    return {
      rank: idx + 1,
      groupId: g.id,
      blockName: g.blockName,
      teamName: g.teamName,
      topic: g.topic,
      demoUrl: g.demoUrl,
      memberCount: g.members.length,
      voteCount: count,
      percentage: pct,
    };
  });

  const blockByGroup = new Map(groups.map((g) => [g.id, g.blockName]));
  const recentPublicAudit = auditRes.logs
    .filter((l) => l.eventType === "VOTE_CAST" && l.outcome === "SUCCESS")
    .slice(0, 20)
    .map((l) => ({
      id: l.id,
      mssvMasked: l.mssvMasked,
      targetGroupId: hidden ? null : l.targetGroupId,
      targetTeamName: hidden ? null : l.targetTeamName,
      targetBlockName: hidden || !l.targetGroupId ? null : (blockByGroup.get(l.targetGroupId) ?? null),
      receiptCode: l.receiptCode,
      createdAt: l.createdAt,
    }));

  return {
    votingOpen: settings.votingOpen,
    hideResults: settings.hideResults,
    totalVotes: stats.totalVotes,
    totalEligibleVoters: stats.totalEligibleVoters,
    participationRate: stats.participationRate,
    updatedAt: new Date().toISOString(),
    entries,
    recentPublicAudit,
  };
}

export async function generateStandaloneHtmlReport(): Promise<string> {
  const cfg = getServerConfig();
  const [{ settings, stats }, leaderboard, { logs, fraudStats }] = await Promise.all([
    buildGroupsAndStats(true),
    buildLeaderboard(true),
    getAdminAuditLogs({ limit: 250 }),
  ]);

  const generatedAt = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const top3 = leaderboard.entries.slice(0, 3);
  const podiumOrder = [
    { entry: top3[1], label: "🥈 HẠNG 02 · Á QUÂN", cls: "podium-silver" },
    { entry: top3[0], label: "🥇 HẠNG 01 · QUÁN QUÂN", cls: "podium-gold" },
    { entry: top3[2], label: "🥉 HẠNG 03 · QUÝ QUÂN", cls: "podium-bronze" },
  ]
    .filter((p): p is { entry: NonNullable<(typeof top3)[number]>; label: string; cls: string } => Boolean(p.entry))
    .map(
      ({ entry, label, cls }) => `
      <article class="podium-card ${cls}">
        <div class="podium-head"><span class="podium-badge">${label}</span><span class="mono muted">${escapeHtml(entry.blockName)}</span></div>
        <h3 class="podium-team">${escapeHtml(entry.teamName)}</h3>
        <p class="podium-topic">${escapeHtml(entry.topic || "Sản phẩm Web AI Thực Chiến")}</p>
        <div class="podium-score-row">
          <div><span class="podium-votes mono">${entry.voteCount ?? 0}</span> <span class="muted">phiếu</span></div>
          <span class="podium-pct mono">${(entry.percentage ?? 0).toFixed(1)}%</span>
        </div>
      </article>`
    )
    .join("");

  const svgWidth = 960;
  const rowH = 46;
  const svgHeight = Math.max(120, 36 + leaderboard.entries.length * rowH);
  const barTrack = svgWidth - 220 - 125 - 24;
  const svgBars = leaderboard.entries
    .map((e, idx) => {
      const y = 18 + idx * rowH;
      const pct = Math.max(0, Math.min(100, e.percentage ?? 0));
      const votes = e.voteCount ?? 0;
      const w = votes > 0 ? Math.max(10, Math.round((pct / 100) * barTrack)) : 0;
      const fill = idx === 0 ? "url(#g1)" : idx === 1 ? "url(#g2)" : idx === 2 ? "url(#g3)" : "url(#g4)";
      return `<g transform="translate(0,${y})">
        <text x="8" y="18" class="svg-team">#${e.rank ?? idx + 1} ${escapeHtml(e.teamName)}</text>
        <text x="8" y="34" class="svg-sub">${escapeHtml(e.blockName)}</text>
        <rect x="220" y="8" width="${barTrack}" height="22" rx="11" class="svg-track" />
        ${w > 0 ? `<rect x="220" y="8" width="${w}" height="22" rx="11" fill="${fill}" />` : ""}
        <text x="${svgWidth - 8}" y="24" text-anchor="end" class="svg-val">${votes} phiếu (${pct.toFixed(1)}%)</text>
      </g>`;
    })
    .join("");

  const rankingRows = leaderboard.entries
    .map(
      (e) => `<tr>
        <td class="mono center"><strong>#${e.rank ?? "-"}</strong></td>
        <td class="nowrap">${escapeHtml(e.blockName)}</td>
        <td><strong>${escapeHtml(e.teamName)}</strong></td>
        <td>${escapeHtml(e.topic || "Chưa cập nhật đề tài")}</td>
        <td>${e.demoUrl ? `<a href="${escapeHtml(e.demoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(e.demoUrl)}</a>` : '<span class="muted">Chưa cập nhật</span>'}</td>
        <td class="mono right"><strong>${e.voteCount ?? 0}</strong></td>
        <td class="mono right">${(e.percentage ?? 0).toFixed(1)}%</td>
      </tr>`
    )
    .join("");

  const fraudRows = [
    ["SELF_VOTE_FORBIDDEN", "Tự bình chọn nhóm mình", fraudStats.byErrorCode.SELF_VOTE_FORBIDDEN],
    ["ALREADY_VOTED", "Bình chọn trùng / Race-condition", fraudStats.byErrorCode.ALREADY_VOTED],
    ["VOTER_NOT_FOUND", "Sai cặp (Họ và tên, MSSV)", fraudStats.byErrorCode.VOTER_NOT_FOUND],
    ["VOTING_CLOSED", "Bỏ phiếu khi cổng đóng", fraudStats.byErrorCode.VOTING_CLOSED],
    ["RATE_LIMITED", "Vượt giới hạn tốc độ", fraudStats.byErrorCode.RATE_LIMITED],
  ]
    .map(([code, desc, cnt]) => `<tr><td class="mono"><strong>${code}</strong></td><td>${desc}</td><td class="mono right"><strong>${cnt}</strong></td></tr>`)
    .join("");

  const auditRows = logs
    .map(
      (l) => `<tr>
        <td class="mono nowrap">${escapeHtml(new Date(l.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }))}</td>
        <td class="mono">${escapeHtml(l.mssvRaw || l.mssvMasked || "—")}</td>
        <td>${escapeHtml(l.fullNameInput || "—")}</td>
        <td>${escapeHtml(l.targetTeamName || "—")}</td>
        <td class="nowrap"><span class="badge ${l.outcome === "SUCCESS" ? "ok" : "err"}">${l.outcome === "SUCCESS" ? `HỢP LỆ${l.receiptCode ? ` · ${escapeHtml(l.receiptCode)}` : ""}` : `BỊ CHẶN · ${escapeHtml(l.errorCode || "REJECTED")}`}</span></td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Báo Cáo Kết Quả Bình Chọn — AI Thực Chiến Awards &amp; Showcase</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 32px 20px 56px; background: #070A12; color: #F8FAFC; font-family: "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif; line-height: 1.55; }
    .container { max-width: 1080px; margin: 0 auto; }
    .mono { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .muted { color: #94A3B8; } .right { text-align: right; } .center { text-align: center; } .nowrap { white-space: nowrap; }
    .header { background: #0F172A; border: 1px solid rgba(99,102,241,0.35); border-radius: 20px; padding: 26px 30px; margin-bottom: 22px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; }
    h1 { margin: 6px 0 10px; font-size: 26px; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 13px; color: #CBD5E1; }
    a { color: #38BDF8; text-decoration: none; }
    .print-btn { background: linear-gradient(135deg,#6366F1,#06B6D4); color: #FFF; border: none; border-radius: 10px; padding: 10px 16px; font-weight: 700; cursor: pointer; height: fit-content; }
    .kpis { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 14px; margin-bottom: 22px; }
    .kpi { background: #0F172A; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 16px 18px; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #94A3B8; font-weight: 700; }
    .kpi-val { font-size: 26px; font-weight: 800; margin-top: 6px; }
    .section { background: #0F172A; border: 1px solid rgba(255,255,255,0.1); border-radius: 18px; padding: 22px 24px; margin-bottom: 20px; }
    .podium-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 14px; align-items: end; margin-bottom: 18px; }
    .podium-card { border-radius: 16px; padding: 16px; border: 1px solid rgba(255,255,255,0.12); background: #131D35; }
    .podium-gold { border-color: rgba(245,158,11,0.55); padding-top: 24px; }
    .podium-head { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 8px; }
    .podium-badge { font-weight: 800; color: #FDE68A; }
    .podium-team { margin: 0; font-size: 19px; } .podium-topic { margin: 6px 0 12px; font-size: 13px; color: #CBD5E1; }
    .podium-score-row { display: flex; justify-content: space-between; align-items: baseline; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 10px; }
    .podium-votes { font-size: 24px; font-weight: 800; } .podium-pct { color: #38BDF8; font-weight: 700; }
    svg.bar-chart { width: 100%; height: auto; display: block; background: rgba(7,10,18,0.55); border-radius: 14px; padding: 8px; }
    .svg-team { fill: #F8FAFC; font-size: 13px; font-weight: 700; } .svg-sub { fill: #94A3B8; font-size: 11px; }
    .svg-track { fill: rgba(51,65,85,0.55); } .svg-val { fill: #E2E8F0; font-size: 12px; font-weight: 700; font-family: monospace; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,0.07); text-align: left; }
    th { background: rgba(30,41,59,0.75); color: #CBD5E1; font-size: 11px; text-transform: uppercase; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; font-family: monospace; }
    .badge.ok { background: rgba(16,185,129,0.16); color: #34D399; border: 1px solid rgba(16,185,129,0.35); }
    .badge.err { background: rgba(244,63,94,0.16); color: #FB7185; border: 1px solid rgba(244,63,94,0.35); }
    @media (max-width: 820px) { .kpis { grid-template-columns: repeat(2,1fr); } .podium-grid { grid-template-columns: 1fr; } }
    @page { size: A4 portrait; margin: 12mm; }
    @media print {
      body { background: #FFF !important; color: #0F172A !important; padding: 0; }
      .no-print { display: none !important; }
      .header, .kpi, .section, .podium-card { background: #FFF !important; border-color: #CBD5E1 !important; color: #0F172A !important; }
      .svg-team, .svg-val { fill: #0F172A !important; } .svg-track { fill: #E2E8F0 !important; }
      th { background: #F1F5F9 !important; color: #0F172A !important; }
      tr, .kpi, .podium-card { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="header">
      <div>
        <div class="mono" style="font-size:11px;color:#A5B4FC;font-weight:700">AI THỰC CHIẾN · OFFICIAL VOTING REPORT</div>
        <h1>Báo Cáo Kết Quả Bình Chọn Sản Phẩm Web</h1>
        <div class="meta">
          <span><strong>Xuất lúc:</strong> <span class="mono">${escapeHtml(generatedAt)} (ICT)</span></span>
          <span><strong>Cổng:</strong> ${settings.votingOpen ? "Đang mở" : "Đã đóng"}</span>
          <span><strong>Nguồn Sheet:</strong> <a href="${escapeHtml(cfg.googleSheetCsvUrl)}" target="_blank" rel="noopener noreferrer">Google Sheet CSV</a></span>
        </div>
      </div>
      <button type="button" class="print-btn no-print" onclick="window.print()">In / Lưu PDF (Ctrl + P)</button>
    </header>
    <section class="kpis">
      <div class="kpi"><div class="kpi-label">Sinh viên đăng ký</div><div class="kpi-val mono">${stats.totalMembers}</div><div class="muted" style="font-size:12px">${stats.totalEligibleVoters} cử tri hợp lệ</div></div>
      <div class="kpi"><div class="kpi-label">Nhóm dự thi</div><div class="kpi-val mono">${stats.totalGroups}</div><div class="muted" style="font-size:12px">Đồng bộ từ Google Sheet</div></div>
      <div class="kpi"><div class="kpi-label">Phiếu hợp lệ</div><div class="kpi-val mono">${stats.totalVotes} <span style="font-size:15px;color:#38BDF8">(${stats.participationRate.toFixed(1)}%)</span></div></div>
      <div class="kpi"><div class="kpi-label">Gian lận bị chặn</div><div class="kpi-val mono" style="color:#FB7185">${fraudStats.totalBlocked}</div></div>
    </section>
    <section class="section">
      <h2>1. Sân Khấu Top 3 Podium &amp; Biểu Đồ Tỷ Lệ Phiếu</h2>
      <div class="podium-grid">${podiumOrder}</div>
      <svg class="bar-chart" viewBox="0 0 ${svgWidth} ${svgHeight}">
        <defs>
          <linearGradient id="g1" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#FDE68A"/></linearGradient>
          <linearGradient id="g2" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#94A3B8"/><stop offset="100%" stop-color="#E2E8F0"/></linearGradient>
          <linearGradient id="g3" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#C2410C"/><stop offset="100%" stop-color="#FDBA74"/></linearGradient>
          <linearGradient id="g4" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#6366F1"/><stop offset="100%" stop-color="#22D3EE"/></linearGradient>
        </defs>
        ${svgBars}
      </svg>
    </section>
    <section class="section">
      <h2>2. Bảng Xếp Hạng Chi Tiết</h2>
      <div class="table-wrap"><table><thead><tr><th class="center">Hạng</th><th>Khối</th><th>Tên nhóm</th><th>Đề tài</th><th>Link Web Demo</th><th class="right">Phiếu</th><th class="right">Tỷ lệ</th></tr></thead><tbody>${rankingRows}</tbody></table></div>
    </section>
    <section class="section">
      <h2>3. Tổng Hợp Gian Lận Đã Bị Chặn</h2>
      <div class="table-wrap"><table><thead><tr><th>Mã lỗi</th><th>Hành vi</th><th class="right">Số lượt</th></tr></thead><tbody>${fraudRows}</tbody></table></div>
    </section>
    <section class="section">
      <h2>4. Nhật Ký Audit Log (${logs.length} bản ghi)</h2>
      <div class="table-wrap"><table><thead><tr><th>Thời gian</th><th>MSSV</th><th>Họ tên nhập</th><th>Nhóm bầu</th><th>Kết quả</th></tr></thead><tbody>${auditRows || '<tr><td colspan="5" class="muted center">Chưa có bản ghi.</td></tr>'}</tbody></table></div>
    </section>
  </div>
</body>
</html>`;
}
