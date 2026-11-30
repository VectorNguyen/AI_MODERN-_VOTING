import { describe, expect, it } from "vitest";
import { parseRegistrationSheetCsv } from "../src/csv-parser.js";
import { REAL_SHEET_CSV } from "./fixture.js";

describe("parseRegistrationSheetCsv", () => {
  it("parses the real AI Thuc Chien CSV accurately with forward-fill and anomaly detection", () => {
    const parsed = parseRegistrationSheetCsv(REAL_SHEET_CSV);

    expect(parsed.groups).toHaveLength(7);
    expect(parsed.totalMembers).toBe(34);
    expect(parsed.totalEligibleVoters).toBe(33);

    // Check forward-fill worked on Nhóm 3..6 where Tên nhóm only appears in STT 1
    expect(parsed.groups.map((g) => `${g.blockName}:${g.teamName}`)).toEqual([
      "Nhóm 1:Anti-Antigravity",
      "Nhóm 2:VETERAN",
      "Nhóm 3:TopDev",
      "Nhóm 4:NuGit",
      "Nhóm 5:FreeFive",
      "Nhóm 6:J7",
      "Nhóm 7:xelancobandap",
    ]);

    // Check Nhóm 5 skipped empty STT 5 optional slot -> 4 members
    const nhom5 = parsed.groups.find((g) => g.id === "nhom-5");
    expect(nhom5?.members).toHaveLength(4);

    // Check trailing spaces were trimmed on Ngô Thị Kim Ngân and SS204050
    const nhom2 = parsed.groups.find((g) => g.id === "nhom-2");
    const ngan = nhom2?.members.find((m) => m.fullName === "Ngô Thị Kim Ngân");
    expect(ngan).toBeDefined();
    expect(ngan?.mssv).toBeNull();
    expect(ngan?.isEligibleVoter).toBe(false);

    const nhom3 = parsed.groups.find((g) => g.id === "nhom-3");
    const thang = nhom3?.members.find((m) => m.fullName === "Nguyễn Gia Thắng");
    expect(thang?.mssvNormalized).toBe("SS204050");
    expect(thang?.isEligibleVoter).toBe(true);

    // Exactly 1 warning: missing MSSV on row 15
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings[0]?.code).toBe("MISSING_MSSV");
    expect(parsed.warnings[0]?.rowNumber).toBe(15);
  });

  it("resets teamName and topic when Khối nhóm changes and flags duplicate MSSVs", () => {
    const csv = `,Khối nhóm,STT,Tên nhóm,Họ và tên,MSSV,Đề tài
,Nhóm 1,1,Alpha,Nguyễn Văn A,SE100001,Topic Alpha
,,2,,Trần Văn B,SE100002,
,Nhóm 2,1,Beta,Lê Văn C,SE100001,
`;
    const parsed = parseRegistrationSheetCsv(csv);
    expect(parsed.groups).toHaveLength(2);
    expect(parsed.groups[0]?.topic).toBe("Topic Alpha");
    expect(parsed.groups[1]?.topic).toBe("");
    expect(parsed.warnings.some((w) => w.code === "DUPLICATE_MSSV")).toBe(true);
    expect(parsed.totalEligibleVoters).toBe(2);
  });

  it("flags MISSING_NAME when a row has MSSV but blank full name", () => {
    const csv = `,Khối nhóm,STT,Tên nhóm,Họ và tên,MSSV,Đề tài
,Nhóm 5,1,FreeFive,Lê Gia Huy,SE204117,
,,2,,,SE203066,
`;
    const parsed = parseRegistrationSheetCsv(csv);
    expect(parsed.groups[0]?.members[1]?.fullName).toBe("Thành viên (SE203066)");
    expect(parsed.groups[0]?.members[1]?.isEligibleVoter).toBe(false);
    expect(parsed.warnings.some((w) => w.code === "MISSING_NAME")).toBe(true);
  });

  it("throws descriptive error when header row is missing", () => {
    expect(() => parseRegistrationSheetCsv("a,b,c\n1,2,3")).toThrow(/tiêu đề chuẩn/i);
  });
});
