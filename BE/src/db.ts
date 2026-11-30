import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ParsedSheetResult, SyncWarning } from "./csv-parser.js";
import { maskMssv, normalizeFullName, normalizeMssv } from "./normalizer.js";

export interface AppSettings {
  votingOpen: boolean;
  hideResults: boolean;
  lastSyncedAt: string | null;
  lastSyncWarnings: SyncWarning[];
  updatedAt: string;
}

export interface GroupMemberDto {
  id: number;
  slotLabel: string;
  fullName: string;
  hasMssv: boolean;
  isEligibleVoter: boolean;
}

export interface GroupDto {
  id: string;
  blockName: string;
  sortOrder: number;
  teamName: string;
  topic: string;
  description: string;
  demoUrl: string;
  members: GroupMemberDto[];
  voteCount: number | null;
}

export interface LeaderboardEntryDto {
  rank: number | null;
  groupId: string;
  blockName: string;
  teamName: string;
  topic: string;
  demoUrl: string;
  memberCount: number;
  voteCount: number | null;
  percentage: number | null;
}

export interface PublicAuditLogDto {
  id: number;
  mssvMasked: string;
  targetGroupId: string | null;
  targetTeamName: string | null;
  targetBlockName: string | null;
  receiptCode: string;
  createdAt: string;
}

export interface AdminAuditLogDto {
  id: number;
  eventType: string;
  outcome: "SUCCESS" | "REJECTED";
  errorCode: string;
  mssvMasked: string;
  mssvRaw: string;
  fullNameInput: string;
  targetGroupId: string | null;
  targetTeamName: string | null;
  receiptCode: string;
  ipHash: string;
  userAgent: string;
  createdAt: string;
}

export interface FraudStatsDto {
  totalBlocked: number;
  byErrorCode: {
    VOTER_NOT_FOUND: number;
    SELF_VOTE_FORBIDDEN: number;
    ALREADY_VOTED: number;
    VOTING_CLOSED: number;
    RATE_LIMITED: number;
  };
}

export interface VoterVerifySuccess {
  ok: true;
  fullName: string;
  mssv: string;
  mssvMasked: string;
  groupId: string;
  blockName: string;
  teamName: string;
  alreadyVoted: boolean;
  votedGroupId: string | null;
  votedTeamName: string | null;
  receiptCode: string | null;
  votedAt: string | null;
}

export interface VoterVerifyFailure {
  ok: false;
  status: 403;
  code: "VOTER_NOT_FOUND";
  message: string;
}

export interface CastVoteSuccess {
  ok: true;
  voteId: number;
  receiptCode: string;
  mssvMasked: string;
  voterGroupId: string;
  targetGroupId: string;
  targetTeamName: string;
  targetBlockName: string;
  createdAt: string;
}

export interface CastVoteFailure {
  ok: false;
  status: 400 | 403 | 404 | 409;
  code:
    | "VOTING_CLOSED"
    | "VOTER_NOT_FOUND"
    | "SELF_VOTE_FORBIDDEN"
    | "ALREADY_VOTED"
    | "TARGET_GROUP_NOT_FOUND";
  message: string;
  votedAt?: string;
  votedTeamName?: string;
}

export interface AuditInput {
  eventType: string;
  outcome: "SUCCESS" | "REJECTED";
  errorCode?: string;
  mssvRaw?: string;
  fullNameInput?: string;
  targetGroupId?: string | null;
  receiptCode?: string;
  ipHash: string;
  userAgent: string;
}

function generateReceiptCode(): string {
  return `ATC-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export class VotingDatabase {
  private readonly db: DatabaseSync;

  constructor(dbPath: string, initialVotingOpen: boolean = true) {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.migrate(initialVotingOpen);
  }

  close(): void {
    this.db.close();
  }

  private migrate(initialVotingOpen: boolean): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        voting_open INTEGER NOT NULL DEFAULT 1,
        hide_results INTEGER NOT NULL DEFAULT 0,
        last_synced_at TEXT,
        last_sync_warnings_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        block_name TEXT NOT NULL UNIQUE,
        sort_order INTEGER NOT NULL,
        team_name TEXT NOT NULL,
        topic TEXT NOT NULL DEFAULT '',
        topic_overridden INTEGER NOT NULL DEFAULT 0,
        description TEXT NOT NULL DEFAULT '',
        demo_url TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        slot_label TEXT NOT NULL,
        full_name TEXT NOT NULL,
        full_name_normalized TEXT NOT NULL,
        mssv TEXT,
        mssv_normalized TEXT UNIQUE,
        is_eligible_voter INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS votes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mssv_normalized TEXT NOT NULL UNIQUE,
        voter_group_id TEXT NOT NULL REFERENCES groups(id),
        target_group_id TEXT NOT NULL REFERENCES groups(id),
        receipt_code TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        CHECK (voter_group_id <> target_group_id)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        outcome TEXT NOT NULL,
        error_code TEXT NOT NULL DEFAULT '',
        mssv_masked TEXT NOT NULL DEFAULT '',
        mssv_raw TEXT NOT NULL DEFAULT '',
        full_name_input TEXT NOT NULL DEFAULT '',
        target_group_id TEXT,
        receipt_code TEXT NOT NULL DEFAULT '',
        ip_hash TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_members_group ON members(group_id);
      CREATE INDEX IF NOT EXISTS idx_votes_target ON votes(target_group_id);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC, id DESC);
    `);

    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT OR IGNORE INTO app_settings (id, voting_open, hide_results, last_synced_at, last_sync_warnings_json, updated_at)
         VALUES (1, ?, 0, NULL, '[]', ?)`
      )
      .run(initialVotingOpen ? 1 : 0, now);
  }

  getSettings(): AppSettings {
    const row = this.db
      .prepare(
        `SELECT voting_open, hide_results, last_synced_at, last_sync_warnings_json, updated_at
         FROM app_settings WHERE id = 1`
      )
      .get() as {
      voting_open: number;
      hide_results: number;
      last_synced_at: string | null;
      last_sync_warnings_json: string;
      updated_at: string;
    };

    let warnings: SyncWarning[] = [];
    try {
      const parsed = JSON.parse(row.last_sync_warnings_json) as unknown;
      if (Array.isArray(parsed)) warnings = parsed as SyncWarning[];
    } catch {
      warnings = [];
    }

    return {
      votingOpen: row.voting_open === 1,
      hideResults: row.hide_results === 1,
      lastSyncedAt: row.last_synced_at,
      lastSyncWarnings: warnings,
      updatedAt: row.updated_at,
    };
  }

  updateSettings(patch: { votingOpen?: boolean; hideResults?: boolean }): AppSettings {
    const current = this.getSettings();
    const votingOpen = patch.votingOpen ?? current.votingOpen;
    const hideResults = patch.hideResults ?? current.hideResults;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE app_settings
         SET voting_open = ?, hide_results = ?, updated_at = ?
         WHERE id = 1`
      )
      .run(votingOpen ? 1 : 0, hideResults ? 1 : 0, now);

    return this.getSettings();
  }

  upsertSyncedSheet(parsed: ParsedSheetResult): {
    syncedAt: string;
    groupCount: number;
    totalMembers: number;
    totalEligibleVoters: number;
    warnings: SyncWarning[];
  } {
    const now = new Date().toISOString();

    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const existingGroups = new Map<
        string,
        { topic: string; topic_overridden: number; description: string; demo_url: string }
      >();
      const rows = this.db
        .prepare(`SELECT id, topic, topic_overridden, description, demo_url FROM groups`)
        .all() as Array<{
        id: string;
        topic: string;
        topic_overridden: number;
        description: string;
        demo_url: string;
      }>;
      for (const r of rows) {
        existingGroups.set(r.id, r);
      }

      const activeIds: string[] = [];
      const upsertGroupStmt = this.db.prepare(`
        INSERT INTO groups (
          id, block_name, sort_order, team_name, topic, topic_overridden,
          description, demo_url, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          block_name = excluded.block_name,
          sort_order = excluded.sort_order,
          team_name = excluded.team_name,
          topic = excluded.topic,
          topic_overridden = excluded.topic_overridden,
          description = excluded.description,
          demo_url = excluded.demo_url,
          is_active = 1,
          updated_at = excluded.updated_at
      `);

      for (const g of parsed.groups) {
        activeIds.push(g.id);
        const prev = existingGroups.get(g.id);
        const keepOverride = prev && prev.topic_overridden === 1;
        const resolvedTopic = keepOverride ? prev.topic : g.topic || prev?.topic || "";
        const resolvedTopicOverridden = keepOverride ? 1 : 0;
        const resolvedDesc = prev?.description ?? "";
        const resolvedDemoUrl = prev?.demo_url ?? "";

        upsertGroupStmt.run(
          g.id,
          g.blockName,
          g.sortOrder,
          g.teamName,
          resolvedTopic,
          resolvedTopicOverridden,
          resolvedDesc,
          resolvedDemoUrl,
          now,
          now
        );
      }

      // Mark removed groups inactive without deleting historical votes
      if (activeIds.length > 0) {
        const placeholders = activeIds.map(() => "?").join(",");
        this.db
          .prepare(`UPDATE groups SET is_active = 0, updated_at = ? WHERE id NOT IN (${placeholders})`)
          .run(now, ...activeIds);
      }

      // Refresh member roster cleanly inside the same transaction
      this.db.prepare(`DELETE FROM members`).run();
      const insertMemberStmt = this.db.prepare(`
        INSERT INTO members (
          group_id, slot_label, full_name, full_name_normalized,
          mssv, mssv_normalized, is_eligible_voter, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const g of parsed.groups) {
        for (const m of g.members) {
          insertMemberStmt.run(
            g.id,
            m.slotLabel,
            m.fullName,
            m.fullNameNormalized,
            m.mssv,
            m.mssvNormalized,
            m.isEligibleVoter ? 1 : 0,
            now,
            now
          );
        }
      }

      this.db
        .prepare(
          `UPDATE app_settings
           SET last_synced_at = ?, last_sync_warnings_json = ?, updated_at = ?
           WHERE id = 1`
        )
        .run(now, JSON.stringify(parsed.warnings), now);

      this.db.exec("COMMIT;");
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }

    return {
      syncedAt: now,
      groupCount: parsed.groups.length,
      totalMembers: parsed.totalMembers,
      totalEligibleVoters: parsed.totalEligibleVoters,
      warnings: parsed.warnings,
    };
  }

  updateGroupMetadata(
    groupId: string,
    patch: { demoUrl?: string; topic?: string; description?: string }
  ): GroupDto | null {
    const existing = this.db
      .prepare(`SELECT id, topic, topic_overridden, description, demo_url FROM groups WHERE id = ?`)
      .get(groupId) as
      | {
          id: string;
          topic: string;
          topic_overridden: number;
          description: string;
          demo_url: string;
        }
      | undefined;

    if (!existing) return null;

    const now = new Date().toISOString();
    const nextTopic = patch.topic !== undefined ? patch.topic.trim() : existing.topic;
    const nextTopicOverridden = patch.topic !== undefined ? 1 : existing.topic_overridden;
    const nextDesc = patch.description !== undefined ? patch.description.trim() : existing.description;
    const nextDemoUrl = patch.demoUrl !== undefined ? patch.demoUrl.trim() : existing.demo_url;

    this.db
      .prepare(
        `UPDATE groups
         SET topic = ?, topic_overridden = ?, description = ?, demo_url = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextTopic, nextTopicOverridden, nextDesc, nextDemoUrl, now, groupId);

    const groups = this.getGroups(true);
    return groups.find((g) => g.id === groupId) ?? null;
  }

  getStats(): {
    totalGroups: number;
    totalMembers: number;
    totalEligibleVoters: number;
    totalVotes: number;
    participationRate: number;
  } {
    const groupRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM groups WHERE is_active = 1`)
      .get() as { cnt: number };
    const memberRow = this.db
      .prepare(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN is_eligible_voter = 1 THEN 1 ELSE 0 END) AS eligible
         FROM members`
      )
      .get() as { total: number; eligible: number | null };
    const voteRow = this.db.prepare(`SELECT COUNT(*) AS cnt FROM votes`).get() as { cnt: number };

    const eligible = memberRow.eligible ?? 0;
    const participationRate =
      eligible > 0 ? Math.round((voteRow.cnt / eligible) * 1000) / 10 : 0;

    return {
      totalGroups: groupRow.cnt,
      totalMembers: memberRow.total,
      totalEligibleVoters: eligible,
      totalVotes: voteRow.cnt,
      participationRate,
    };
  }

  getGroups(includeVotes: boolean): GroupDto[] {
    const settings = this.getSettings();
    const revealVotes = includeVotes || !settings.hideResults;

    const groupRows = this.db
      .prepare(
        `SELECT g.id, g.block_name, g.sort_order, g.team_name, g.topic, g.description, g.demo_url,
                COUNT(v.id) AS vote_count
         FROM groups g
         LEFT JOIN votes v ON v.target_group_id = g.id
         WHERE g.is_active = 1
         GROUP BY g.id
         ORDER BY g.sort_order ASC`
      )
      .all() as Array<{
      id: string;
      block_name: string;
      sort_order: number;
      team_name: string;
      topic: string;
      description: string;
      demo_url: string;
      vote_count: number;
    }>;

    const memberRows = this.db
      .prepare(
        `SELECT id, group_id, slot_label, full_name, mssv, is_eligible_voter
         FROM members
         ORDER BY id ASC`
      )
      .all() as Array<{
      id: number;
      group_id: string;
      slot_label: string;
      full_name: string;
      mssv: string | null;
      is_eligible_voter: number;
    }>;

    const membersByGroup = new Map<string, GroupMemberDto[]>();
    for (const m of memberRows) {
      const list = membersByGroup.get(m.group_id) ?? [];
      list.push({
        id: m.id,
        slotLabel: m.slot_label,
        fullName: m.full_name,
        hasMssv: Boolean(m.mssv),
        isEligibleVoter: m.is_eligible_voter === 1,
      });
      membersByGroup.set(m.group_id, list);
    }

    return groupRows.map((g) => ({
      id: g.id,
      blockName: g.block_name,
      sortOrder: g.sort_order,
      teamName: g.team_name,
      topic: g.topic,
      description: g.description,
      demoUrl: g.demo_url,
      members: membersByGroup.get(g.id) ?? [],
      voteCount: revealVotes ? g.vote_count : null,
    }));
  }

  recordAudit(input: AuditInput): void {
    const now = new Date().toISOString();
    const mssvRaw = input.mssvRaw ? normalizeMssv(input.mssvRaw) : "";
    const mssvMasked = mssvRaw ? maskMssv(mssvRaw) : "";
    this.db
      .prepare(
        `INSERT INTO audit_logs (
          event_type, outcome, error_code, mssv_masked, mssv_raw, full_name_input,
          target_group_id, receipt_code, ip_hash, user_agent, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.eventType,
        input.outcome,
        input.errorCode ?? "",
        mssvMasked,
        mssvRaw,
        input.fullNameInput ?? "",
        input.targetGroupId ?? null,
        input.receiptCode ?? "",
        input.ipHash,
        input.userAgent.slice(0, 240),
        now
      );
  }

  verifyVoter(
    fullNameInput: string,
    mssvInput: string,
    ctx: { ipHash: string; userAgent: string }
  ): VoterVerifySuccess | VoterVerifyFailure {
    const nameNorm = normalizeFullName(fullNameInput);
    const mssvNorm = normalizeMssv(mssvInput);

    const member = this.db
      .prepare(
        `SELECT m.full_name, m.full_name_normalized, m.mssv_normalized, m.group_id,
                g.block_name, g.team_name
         FROM members m
         JOIN groups g ON g.id = m.group_id
         WHERE m.mssv_normalized = ? AND m.is_eligible_voter = 1 AND g.is_active = 1`
      )
      .get(mssvNorm) as
      | {
          full_name: string;
          full_name_normalized: string;
          mssv_normalized: string;
          group_id: string;
          block_name: string;
          team_name: string;
        }
      | undefined;

    if (!member || member.full_name_normalized !== nameNorm) {
      this.recordAudit({
        eventType: "VOTER_VERIFY",
        outcome: "REJECTED",
        errorCode: "VOTER_NOT_FOUND",
        mssvRaw: mssvInput,
        fullNameInput,
        ipHash: ctx.ipHash,
        userAgent: ctx.userAgent,
      });
      return {
        ok: false,
        status: 403,
        code: "VOTER_NOT_FOUND",
        message:
          "Không tìm thấy cặp (Họ và tên, MSSV) khớp trong danh sách đăng ký. Vui lòng kiểm tra lại chính tả có dấu và mã sinh viên.",
      };
    }

    const existingVote = this.db
      .prepare(
        `SELECT v.target_group_id, v.receipt_code, v.created_at, g.team_name
         FROM votes v
         JOIN groups g ON g.id = v.target_group_id
         WHERE v.mssv_normalized = ?`
      )
      .get(member.mssv_normalized) as
      | {
          target_group_id: string;
          receipt_code: string;
          created_at: string;
          team_name: string;
        }
      | undefined;

    return {
      ok: true,
      fullName: member.full_name,
      mssv: member.mssv_normalized,
      mssvMasked: maskMssv(member.mssv_normalized),
      groupId: member.group_id,
      blockName: member.block_name,
      teamName: member.team_name,
      alreadyVoted: Boolean(existingVote),
      votedGroupId: existingVote?.target_group_id ?? null,
      votedTeamName: existingVote?.team_name ?? null,
      receiptCode: existingVote?.receipt_code ?? null,
      votedAt: existingVote?.created_at ?? null,
    };
  }

  /**
   * Atomic server-side vote cast inside SQLite BEGIN IMMEDIATE transaction:
   * 1. Checks voting_open
   * 2. Verifies (fullName, mssv) against DB (NFC, whitespace, case-insensitive)
   * 3. Looks up voter's own group strictly from DB (never trusts client group) -> blocks self-vote
   * 4. Inserts into votes with UNIQUE(mssv_normalized) + CHECK(voter_group_id <> target_group_id)
   * 5. Records immutable audit_logs entry for both success and rejection
   */
  castVote(
    fullNameInput: string,
    mssvInput: string,
    targetGroupId: string,
    ctx: { ipHash: string; userAgent: string }
  ): CastVoteSuccess | CastVoteFailure {
    const nameNorm = normalizeFullName(fullNameInput);
    const mssvNorm = normalizeMssv(mssvInput);
    const now = new Date().toISOString();

    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const settingsRow = this.db
        .prepare(`SELECT voting_open FROM app_settings WHERE id = 1`)
        .get() as { voting_open: number };

      if (settingsRow.voting_open !== 1) {
        this.recordAudit({
          eventType: "VOTE_CAST",
          outcome: "REJECTED",
          errorCode: "VOTING_CLOSED",
          mssvRaw: mssvInput,
          fullNameInput,
          targetGroupId,
          ipHash: ctx.ipHash,
          userAgent: ctx.userAgent,
        });
        this.db.exec("COMMIT;");
        return {
          ok: false,
          status: 403,
          code: "VOTING_CLOSED",
          message: "Cổng bình chọn hiện đang đóng. Vui lòng chờ Ban tổ chức mở cổng.",
        };
      }

      const targetGroup = this.db
        .prepare(`SELECT id, block_name, team_name FROM groups WHERE id = ? AND is_active = 1`)
        .get(targetGroupId) as
        | { id: string; block_name: string; team_name: string }
        | undefined;

      if (!targetGroup) {
        this.recordAudit({
          eventType: "VOTE_CAST",
          outcome: "REJECTED",
          errorCode: "TARGET_GROUP_NOT_FOUND",
          mssvRaw: mssvInput,
          fullNameInput,
          targetGroupId,
          ipHash: ctx.ipHash,
          userAgent: ctx.userAgent,
        });
        this.db.exec("COMMIT;");
        return {
          ok: false,
          status: 404,
          code: "TARGET_GROUP_NOT_FOUND",
          message: "Nhóm bạn chọn không tồn tại hoặc không còn dự thi.",
        };
      }

      // Lookup voter strictly from DB — NEVER trust any voter group from FE
      const member = this.db
        .prepare(
          `SELECT m.full_name, m.full_name_normalized, m.mssv_normalized, m.group_id
           FROM members m
           JOIN groups g ON g.id = m.group_id
           WHERE m.mssv_normalized = ? AND m.is_eligible_voter = 1 AND g.is_active = 1`
        )
        .get(mssvNorm) as
        | {
            full_name: string;
            full_name_normalized: string;
            mssv_normalized: string;
            group_id: string;
          }
        | undefined;

      if (!member || member.full_name_normalized !== nameNorm) {
        this.recordAudit({
          eventType: "VOTE_CAST",
          outcome: "REJECTED",
          errorCode: "VOTER_NOT_FOUND",
          mssvRaw: mssvInput,
          fullNameInput,
          targetGroupId,
          ipHash: ctx.ipHash,
          userAgent: ctx.userAgent,
        });
        this.db.exec("COMMIT;");
        return {
          ok: false,
          status: 403,
          code: "VOTER_NOT_FOUND",
          message:
            "Không khớp cặp (Họ và tên, MSSV) trong danh sách đăng ký. Phiếu bầu bị từ chối.",
        };
      }

      // Anti-Self-Vote: server-verified voter_group_id === targetGroupId
      if (member.group_id === targetGroup.id) {
        this.recordAudit({
          eventType: "VOTE_CAST",
          outcome: "REJECTED",
          errorCode: "SELF_VOTE_FORBIDDEN",
          mssvRaw: member.mssv_normalized,
          fullNameInput: member.full_name,
          targetGroupId: targetGroup.id,
          ipHash: ctx.ipHash,
          userAgent: ctx.userAgent,
        });
        this.db.exec("COMMIT;");
        return {
          ok: false,
          status: 403,
          code: "SELF_VOTE_FORBIDDEN",
          message: "Không thể tự bình chọn cho chính nhóm của bạn.",
        };
      }

      // Check existing vote or race-condition via UNIQUE(mssv_normalized)
      const receiptCode = generateReceiptCode();
      const insertResult = this.db
        .prepare(
          `INSERT OR IGNORE INTO votes (mssv_normalized, voter_group_id, target_group_id, receipt_code, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(member.mssv_normalized, member.group_id, targetGroup.id, receiptCode, now);

      if (insertResult.changes === 0) {
        const prevVote = this.db
          .prepare(
            `SELECT v.created_at, g.team_name
             FROM votes v JOIN groups g ON g.id = v.target_group_id
             WHERE v.mssv_normalized = ?`
          )
          .get(member.mssv_normalized) as { created_at: string; team_name: string } | undefined;

        this.recordAudit({
          eventType: "VOTE_CAST",
          outcome: "REJECTED",
          errorCode: "ALREADY_VOTED",
          mssvRaw: member.mssv_normalized,
          fullNameInput: member.full_name,
          targetGroupId: targetGroup.id,
          ipHash: ctx.ipHash,
          userAgent: ctx.userAgent,
        });
        this.db.exec("COMMIT;");
        return {
          ok: false,
          status: 409,
          code: "ALREADY_VOTED",
          message: `MSSV ${member.mssv_normalized} đã bình chọn trước đó. Mỗi sinh viên chỉ được bầu duy nhất 1 lần.`,
          votedAt: prevVote?.created_at,
          votedTeamName: prevVote?.team_name,
        };
      }

      this.recordAudit({
        eventType: "VOTE_CAST",
        outcome: "SUCCESS",
        errorCode: "",
        mssvRaw: member.mssv_normalized,
        fullNameInput: member.full_name,
        targetGroupId: targetGroup.id,
        receiptCode,
        ipHash: ctx.ipHash,
        userAgent: ctx.userAgent,
      });

      this.db.exec("COMMIT;");

      return {
        ok: true,
        voteId: Number(insertResult.lastInsertRowid),
        receiptCode,
        mssvMasked: maskMssv(member.mssv_normalized),
        voterGroupId: member.group_id,
        targetGroupId: targetGroup.id,
        targetTeamName: targetGroup.team_name,
        targetBlockName: targetGroup.block_name,
        createdAt: now,
      };
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }
  }

  getLeaderboard(isAdminView: boolean): {
    votingOpen: boolean;
    hideResults: boolean;
    totalVotes: number;
    totalEligibleVoters: number;
    participationRate: number;
    updatedAt: string;
    entries: LeaderboardEntryDto[];
    recentPublicAudit: PublicAuditLogDto[];
  } {
    const settings = this.getSettings();
    const stats = this.getStats();
    const hidden = settings.hideResults && !isAdminView;

    const rows = this.db
      .prepare(
        `SELECT g.id, g.block_name, g.sort_order, g.team_name, g.topic, g.demo_url,
                (SELECT COUNT(*) FROM members m WHERE m.group_id = g.id) AS member_count,
                COUNT(v.id) AS vote_count,
                MAX(v.created_at) AS last_vote_at
         FROM groups g
         LEFT JOIN votes v ON v.target_group_id = g.id
         WHERE g.is_active = 1
         GROUP BY g.id
         ORDER BY ${hidden ? "g.sort_order ASC" : "vote_count DESC, g.sort_order ASC"}`
      )
      .all() as Array<{
      id: string;
      block_name: string;
      sort_order: number;
      team_name: string;
      topic: string;
      demo_url: string;
      member_count: number;
      vote_count: number;
      last_vote_at: string | null;
    }>;

    const entries: LeaderboardEntryDto[] = rows.map((r, idx) => {
      if (hidden) {
        return {
          rank: null,
          groupId: r.id,
          blockName: r.block_name,
          teamName: r.team_name,
          topic: r.topic,
          demoUrl: r.demo_url,
          memberCount: r.member_count,
          voteCount: null,
          percentage: null,
        };
      }
      const pct =
        stats.totalVotes > 0 ? Math.round((r.vote_count / stats.totalVotes) * 1000) / 10 : 0;
      return {
        rank: idx + 1,
        groupId: r.id,
        blockName: r.block_name,
        teamName: r.team_name,
        topic: r.topic,
        demoUrl: r.demo_url,
        memberCount: r.member_count,
        voteCount: r.vote_count,
        percentage: pct,
      };
    });

    const publicLogs = this.db
      .prepare(
        `SELECT a.id, a.mssv_masked, a.target_group_id, a.receipt_code, a.created_at,
                g.team_name, g.block_name
         FROM audit_logs a
         LEFT JOIN groups g ON g.id = a.target_group_id
         WHERE a.event_type = 'VOTE_CAST' AND a.outcome = 'SUCCESS'
         ORDER BY a.id DESC
         LIMIT 20`
      )
      .all() as Array<{
      id: number;
      mssv_masked: string;
      target_group_id: string | null;
      receipt_code: string;
      created_at: string;
      team_name: string | null;
      block_name: string | null;
    }>;

    const recentPublicAudit: PublicAuditLogDto[] = publicLogs.map((l) => ({
      id: l.id,
      mssvMasked: l.mssv_masked,
      // When Blind Mode is ON, redact target team so voters can't count votes from the public log!
      targetGroupId: hidden ? null : l.target_group_id,
      targetTeamName: hidden ? null : l.team_name,
      targetBlockName: hidden ? null : l.block_name,
      receiptCode: l.receipt_code,
      createdAt: l.created_at,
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

  getAdminAuditLogs(filter?: { outcome?: string; errorCode?: string; limit?: number }): {
    logs: AdminAuditLogDto[];
    fraudStats: FraudStatsDto;
  } {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (filter?.outcome === "SUCCESS" || filter?.outcome === "REJECTED") {
      conditions.push("a.outcome = ?");
      params.push(filter.outcome);
    }
    if (filter?.errorCode && filter.errorCode.trim() !== "") {
      conditions.push("a.error_code = ?");
      params.push(filter.errorCode.trim());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.min(Math.max(filter?.limit ?? 100, 1), 500);

    const rows = this.db
      .prepare(
        `SELECT a.id, a.event_type, a.outcome, a.error_code, a.mssv_masked, a.mssv_raw,
                a.full_name_input, a.target_group_id, a.receipt_code, a.ip_hash, a.user_agent, a.created_at,
                g.team_name
         FROM audit_logs a
         LEFT JOIN groups g ON g.id = a.target_group_id
         ${whereClause}
         ORDER BY a.id DESC
         LIMIT ?`
      )
      .all(...params, limit) as Array<{
      id: number;
      event_type: string;
      outcome: "SUCCESS" | "REJECTED";
      error_code: string;
      mssv_masked: string;
      mssv_raw: string;
      full_name_input: string;
      target_group_id: string | null;
      receipt_code: string;
      ip_hash: string;
      user_agent: string;
      created_at: string;
      team_name: string | null;
    }>;

    const statsRows = this.db
      .prepare(
        `SELECT error_code, COUNT(*) AS cnt
         FROM audit_logs
         WHERE outcome = 'REJECTED'
         GROUP BY error_code`
      )
      .all() as Array<{ error_code: string; cnt: number }>;

    const byErrorCode = {
      VOTER_NOT_FOUND: 0,
      SELF_VOTE_FORBIDDEN: 0,
      ALREADY_VOTED: 0,
      VOTING_CLOSED: 0,
      RATE_LIMITED: 0,
    };
    let totalBlocked = 0;

    for (const s of statsRows) {
      totalBlocked += s.cnt;
      if (s.error_code in byErrorCode) {
        byErrorCode[s.error_code as keyof typeof byErrorCode] = s.cnt;
      }
    }

    return {
      logs: rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        outcome: r.outcome,
        errorCode: r.error_code,
        mssvMasked: r.mssv_masked,
        mssvRaw: r.mssv_raw,
        fullNameInput: r.full_name_input,
        targetGroupId: r.target_group_id,
        targetTeamName: r.team_name,
        receiptCode: r.receipt_code,
        ipHash: r.ip_hash,
        userAgent: r.user_agent,
        createdAt: r.created_at,
      })),
      fraudStats: {
        totalBlocked,
        byErrorCode,
      },
    };
  }
}
