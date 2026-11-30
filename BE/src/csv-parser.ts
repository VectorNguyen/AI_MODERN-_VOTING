import {
  cleanText,
  extractBlockSortOrder,
  normalizeFullName,
  normalizeMssv,
  slugifyBlock,
} from "./normalizer.js";

export interface ParsedMember {
  slotLabel: string;
  fullName: string;
  fullNameNormalized: string;
  mssv: string | null;
  mssvNormalized: string | null;
  isEligibleVoter: boolean;
}

export interface ParsedGroup {
  id: string;
  blockName: string;
  sortOrder: number;
  teamName: string;
  topic: string;
  members: ParsedMember[];
}

export interface SyncWarning {
  rowNumber: number;
  blockName: string;
  teamName: string;
  code: "MISSING_MSSV" | "MISSING_NAME" | "DUPLICATE_MSSV" | "EMPTY_TEAM_NAME";
  message: string;
}

export interface ParsedSheetResult {
  groups: ParsedGroup[];
  totalMembers: number;
  totalEligibleVoters: number;
  warnings: SyncWarning[];
}

/**
 * RFC 4180 compliant CSV parser handling quoted fields, escaped quotes (""),
 * UTF-8 BOM, and CRLF/LF line endings.
 */
export function parseRawCsv(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * Parse the official AI Thực Chiến Google Sheet CSV export:
 * - Header located at row 5 (0-indexed row 4), columns B..G (indices 1..6), ignoring col A and cols I..K.
 * - Forward-fills merged `Khối nhóm`, and scoped `Tên nhóm` & `Đề tài` (reset when `Khối nhóm` changes).
 * - Skips completely empty optional rows, normalizes NFC/whitespace, and emits warnings for missing/duplicate MSSV.
 */
export function parseRegistrationSheetCsv(csvText: string): ParsedSheetResult {
  const rows = parseRawCsv(csvText);

  // Locate header row (expected row 5 -> index 4, but also resiliently find "Khối nhóm" in col B)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const r = rows[i];
    if (!r) continue;
    const colB = cleanText(r[1] ?? "").toLocaleLowerCase("vi-VN");
    const colE = cleanText(r[4] ?? "").toLocaleLowerCase("vi-VN");
    if (colB === "khối nhóm" && colE === "họ và tên") {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      "Không tìm thấy dòng tiêu đề chuẩn (Khối nhóm, STT, Tên nhóm, Họ và tên, MSSV, Đề tài) trong Google Sheet CSV"
    );
  }

  const groupMap = new Map<string, ParsedGroup>();
  const seenMssv = new Set<string>();
  const warnings: SyncWarning[] = [];

  let currentBlock = "";
  let currentTeam = "";
  let currentTopic = "";
  let groupSeq = 0;

  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r) continue;
    const rowNumber = i + 1;

    // Strictly read columns B..G (indices 1..6); ignore col A (0) and right-hand summary cols H..K (7+)
    const blockCell = cleanText(r[1] ?? "");
    const sttCell = cleanText(r[2] ?? "");
    const teamCell = cleanText(r[3] ?? "");
    const nameCell = cleanText(r[4] ?? "");
    const mssvRawCell = cleanText(r[5] ?? "");
    const topicCell = cleanText(r[6] ?? "");

    if (blockCell !== "" && blockCell !== currentBlock) {
      currentBlock = blockCell;
      // Reset team & topic when entering a new Khối nhóm so previous group data never leaks
      currentTeam = "";
      currentTopic = "";
    }

    if (!currentBlock) {
      continue;
    }

    if (teamCell !== "") {
      currentTeam = teamCell;
    }
    if (topicCell !== "") {
      currentTopic = topicCell;
    }

    // Skip empty optional slots (e.g., Row 30: Nhóm 5 STT 5 (Tùy chọn))
    if (nameCell === "" && mssvRawCell === "") {
      continue;
    }

    const groupId = slugifyBlock(currentBlock);
    let group = groupMap.get(groupId);
    if (!group) {
      groupSeq += 1;
      const resolvedTeamName = currentTeam || currentBlock;
      if (!currentTeam) {
        warnings.push({
          rowNumber,
          blockName: currentBlock,
          teamName: resolvedTeamName,
          code: "EMPTY_TEAM_NAME",
          message: `Dòng ${rowNumber} (${currentBlock}): Chưa điền Tên nhóm, tạm dùng "${currentBlock}".`,
        });
      }
      group = {
        id: groupId,
        blockName: currentBlock,
        sortOrder: extractBlockSortOrder(currentBlock, groupSeq),
        teamName: resolvedTeamName,
        topic: currentTopic,
        members: [],
      };
      groupMap.set(groupId, group);
    } else {
      if (currentTeam && group.teamName === group.blockName) {
        group.teamName = currentTeam;
      }
      if (currentTopic && !group.topic) {
        group.topic = currentTopic;
      }
    }

    const mssvNorm = normalizeMssv(mssvRawCell);
    let isEligibleVoter = false;
    let storedMssv: string | null = null;
    let storedMssvNorm: string | null = null;

    if (nameCell === "" && mssvNorm !== "") {
      warnings.push({
        rowNumber,
        blockName: currentBlock,
        teamName: group.teamName,
        code: "MISSING_NAME",
        message: `Dòng ${rowNumber} (${currentBlock} · ${group.teamName}): Có MSSV "${mssvNorm}" nhưng thiếu Họ và tên — chưa đủ điều kiện bình chọn.`,
      });
      group.members.push({
        slotLabel: sttCell || String(group.members.length + 1),
        fullName: `Thành viên (${mssvNorm})`,
        fullNameNormalized: "",
        mssv: mssvNorm,
        mssvNormalized: null,
        isEligibleVoter: false,
      });
      continue;
    }

    if (mssvNorm === "") {
      warnings.push({
        rowNumber,
        blockName: currentBlock,
        teamName: group.teamName,
        code: "MISSING_MSSV",
        message: `Dòng ${rowNumber} (${currentBlock} · ${group.teamName}): Thành viên "${nameCell}" thiếu MSSV — chưa đủ điều kiện bình chọn.`,
      });
    } else if (seenMssv.has(mssvNorm)) {
      warnings.push({
        rowNumber,
        blockName: currentBlock,
        teamName: group.teamName,
        code: "DUPLICATE_MSSV",
        message: `Dòng ${rowNumber} (${currentBlock} · ${group.teamName}): MSSV "${mssvNorm}" bị trùng lặp trong Sheet — bỏ qua quyền bình chọn ở dòng trùng.`,
      });
    } else {
      seenMssv.add(mssvNorm);
      isEligibleVoter = true;
      storedMssv = mssvNorm;
      storedMssvNorm = mssvNorm;
    }

    group.members.push({
      slotLabel: sttCell || String(group.members.length + 1),
      fullName: nameCell,
      fullNameNormalized: normalizeFullName(nameCell),
      mssv: storedMssv,
      mssvNormalized: storedMssvNorm,
      isEligibleVoter,
    });
  }

  const groups = Array.from(groupMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  const totalMembers = groups.reduce((acc, g) => acc + g.members.length, 0);
  const totalEligibleVoters = groups.reduce(
    (acc, g) => acc + g.members.filter((m) => m.isEligibleVoter).length,
    0
  );

  return {
    groups,
    totalMembers,
    totalEligibleVoters,
    warnings,
  };
}
