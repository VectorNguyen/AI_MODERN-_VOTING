import type { VotingDatabase } from "./db.js";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Format timestamp in Vietnam timezone (ICT / Asia/Ho_Chi_Minh) as YYYYMMDD-HHmm
 * for deterministic report filenames: ai-modern-voting-report-YYYYMMDD-HHmm.html
 */
export function buildReportFilename(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "00";
  const y = get("year");
  const m = get("month");
  const d = get("day");
  const hh = get("hour") === "24" ? "00" : get("hour");
  const mm = get("minute");
  return `ai-modern-voting-report-${y}${m}${d}-${hh}${mm}.html`;
}

export interface HtmlReportOptions {
  sheetUrl?: string;
  now?: Date;
}

export function generateHtmlReport(
  db: VotingDatabase,
  options: HtmlReportOptions = {}
): string {
  const now = options.now ?? new Date();
  const sheetUrl = options.sheetUrl ?? "";
  const stats = db.getStats();
  const leaderboard = db.getLeaderboard(true);
  const { logs, fraudStats } = db.getAdminAuditLogs({ limit: 250 });
  const settings = db.getSettings();

  const generatedAt = now.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  // Top 3 Podium HTML (ordered visually #2 Left, #1 Center tallest, #3 Right)
  const top3 = leaderboard.entries.slice(0, 3);
  const podiumOrder: Array<{ entry: (typeof top3)[number] | undefined; tier: 1 | 2 | 3 }> = [
    { entry: top3[1], tier: 2 },
    { entry: top3[0], tier: 1 },
    { entry: top3[2], tier: 3 },
  ];

  const tierMeta = {
    1: { label: "HẠNG 01 · QUÁN QUÂN", cls: "podium-gold", medal: "🥇" },
    2: { label: "HẠNG 02 · Á QUÂN", cls: "podium-silver", medal: "🥈" },
    3: { label: "HẠNG 03 · QUÝ QUÂN", cls: "podium-bronze", medal: "🥉" },
  } as const;

  const podiumHtml = podiumOrder
    .filter((p): p is { entry: NonNullable<(typeof top3)[number]>; tier: 1 | 2 | 3 } =>
      Boolean(p.entry)
    )
    .map(({ entry, tier }) => {
      const m = tierMeta[tier];
      return `
      <article class="podium-card ${m.cls}">
        <div class="podium-head">
          <span class="podium-badge">${m.medal} ${m.label}</span>
          <span class="mono muted">${escapeHtml(entry.blockName)}</span>
        </div>
        <h3 class="podium-team">${escapeHtml(entry.teamName)}</h3>
        <p class="podium-topic">${escapeHtml(entry.topic || "Sản phẩm Web AI Thực Chiến")}</p>
        <div class="podium-score-row">
          <div><span class="podium-votes mono">${entry.voteCount ?? 0}</span> <span class="muted">phiếu</span></div>
          <span class="podium-pct mono">${(entry.percentage ?? 0).toFixed(1)}%</span>
        </div>
      </article>`;
    })
    .join("");

  // Embedded SVG horizontal bar chart for ALL teams
  const chartRowHeight = 46;
  const chartPadTop = 18;
  const chartPadBottom = 18;
  const svgWidth = 960;
  const labelColWidth = 220;
  const rightColWidth = 125;
  const barTrackWidth = svgWidth - labelColWidth - rightColWidth - 24;
  const svgHeight = Math.max(120, chartPadTop + leaderboard.entries.length * chartRowHeight + chartPadBottom);

  const svgBars = leaderboard.entries
    .map((entry, idx) => {
      const y = chartPadTop + idx * chartRowHeight;
      const pct = Math.max(0, Math.min(100, entry.percentage ?? 0));
      const votes = entry.voteCount ?? 0;
      const barWidth = votes > 0 ? Math.max(10, Math.round((pct / 100) * barTrackWidth)) : 0;
      const fill =
        idx === 0
          ? "url(#grad-gold)"
          : idx === 1
            ? "url(#grad-silver)"
            : idx === 2
              ? "url(#grad-bronze)"
              : "url(#grad-primary)";
      const label = `#${entry.rank ?? idx + 1} ${entry.teamName}`;
      const subLabel = entry.blockName;
      return `
        <g transform="translate(0, ${y})">
          <text x="8" y="18" class="svg-team">${escapeHtml(label)}</text>
          <text x="8" y="34" class="svg-sub">${escapeHtml(subLabel)}</text>
          <rect x="${labelColWidth}" y="8" width="${barTrackWidth}" height="22" rx="11" class="svg-track" />
          ${
            barWidth > 0
              ? `<rect x="${labelColWidth}" y="8" width="${barWidth}" height="22" rx="11" fill="${fill}" />`
              : ""
          }
          <text x="${svgWidth - 8}" y="24" text-anchor="end" class="svg-val">${votes} phiếu (${pct.toFixed(1)}%)</text>
        </g>`;
    })
    .join("");

  // Detailed Ranking Table
  const rankingRowsHtml = leaderboard.entries
    .map(
      (e) => `
      <tr>
        <td class="mono center"><strong>#${e.rank ?? "-"}</strong></td>
        <td class="nowrap">${escapeHtml(e.blockName)}</td>
        <td><strong>${escapeHtml(e.teamName)}</strong></td>
        <td>${escapeHtml(e.topic || "Chưa cập nhật đề tài")}</td>
        <td>${
          e.demoUrl
            ? `<a href="${escapeHtml(e.demoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(e.demoUrl)}</a>`
            : `<span class="muted">Chưa cập nhật</span>`
        }</td>
        <td class="mono right"><strong>${e.voteCount ?? 0}</strong></td>
        <td class="mono right">${(e.percentage ?? 0).toFixed(1)}%</td>
      </tr>`
    )
    .join("");

  // Fraud breakdown table
  const fraudBreakdownRows = [
    {
      code: "SELF_VOTE_FORBIDDEN",
      label: "Tự bình chọn nhóm mình",
      defense: "Backend tự tra cứu nhóm từ DB + ràng buộc SQLite CHECK(voter_group_id <> target_group_id)",
      count: fraudStats.byErrorCode.SELF_VOTE_FORBIDDEN,
    },
    {
      code: "ALREADY_VOTED",
      label: "Bình chọn trùng lặp / Race-condition",
      defense: "Transaction BEGIN IMMEDIATE + khóa duy nhất UNIQUE(mssv_normalized)",
      count: fraudStats.byErrorCode.ALREADY_VOTED,
    },
    {
      code: "VOTER_NOT_FOUND",
      label: "Sai cặp (Họ và tên, MSSV) hoặc chưa đăng ký",
      defense: "Chuẩn hóa Unicode NFC tiếng Việt + đối chiếu chính xác danh sách Google Sheet",
      count: fraudStats.byErrorCode.VOTER_NOT_FOUND,
    },
    {
      code: "VOTING_CLOSED",
      label: "Bỏ phiếu khi cổng bình chọn đã đóng",
      defense: "Kiểm tra cờ app_settings.voting_open trong cùng transaction ghi phiếu",
      count: fraudStats.byErrorCode.VOTING_CLOSED,
    },
    {
      code: "RATE_LIMITED",
      label: "Gửi yêu cầu vượt giới hạn tốc độ (Spam)",
      defense: "Sliding-window rate limiter theo IP cho endpoint xác thực & bỏ phiếu",
      count: fraudStats.byErrorCode.RATE_LIMITED,
    },
  ]
    .map(
      (f) => `
      <tr>
        <td class="mono"><strong>${escapeHtml(f.code)}</strong></td>
        <td>${escapeHtml(f.label)}</td>
        <td>${escapeHtml(f.defense)}</td>
        <td class="mono right"><strong>${f.count}</strong></td>
      </tr>`
    )
    .join("");

  // Audit Log rows
  const auditRowsHtml = logs
    .map(
      (l) => `
      <tr>
        <td class="mono nowrap">${escapeHtml(
          new Date(l.createdAt).toLocaleString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
            hour12: false,
          })
        )}</td>
        <td class="mono">${escapeHtml(l.mssvRaw || l.mssvMasked || "—")}</td>
        <td>${escapeHtml(l.fullNameInput || "—")}</td>
        <td>${escapeHtml(l.targetTeamName || "—")}</td>
        <td class="nowrap"><span class="badge ${l.outcome === "SUCCESS" ? "ok" : "err"}">${
          l.outcome === "SUCCESS"
            ? `HỢP LỆ${l.receiptCode ? ` · ${escapeHtml(l.receiptCode)}` : ""}`
            : `BỊ CHẶN · ${escapeHtml(l.errorCode || "REJECTED")}`
        }</span></td>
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
    :root {
      --bg: #070A12;
      --surface: #0F172A;
      --surface-soft: #131D35;
      --border: rgba(255, 255, 255, 0.1);
      --text: #F8FAFC;
      --text-soft: #CBD5E1;
      --muted: #94A3B8;
      --indigo: #6366F1;
      --cyan: #22D3EE;
      --emerald: #10B981;
      --rose: #F43F5E;
      --gold: #F59E0B;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 20px 56px;
      background:
        radial-gradient(65% 40% at 10% 0%, rgba(99, 102, 241, 0.16), transparent 65%),
        radial-gradient(55% 35% at 90% 0%, rgba(34, 211, 238, 0.12), transparent 60%),
        var(--bg);
      color: var(--text);
      font-family: "Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    .container { max-width: 1080px; margin: 0 auto; }
    .mono { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
    .muted { color: var(--muted); }
    .right { text-align: right; }
    .center { text-align: center; }
    .nowrap { white-space: nowrap; }

    /* Header */
    .report-header {
      background: linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(15, 23, 42, 0.72));
      border: 1px solid rgba(99, 102, 241, 0.3);
      border-radius: 20px;
      padding: 28px 32px;
      margin-bottom: 24px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 18px;
    }
    .eyebrow {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #A5B4FC;
      background: rgba(99, 102, 241, 0.16);
      border: 1px solid rgba(99, 102, 241, 0.35);
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 10px;
    }
    h1 {
      margin: 0;
      font-size: 28px;
      line-height: 1.25;
      font-weight: 800;
      color: #FFFFFF;
    }
    .meta-grid {
      margin-top: 12px;
      display: flex;
      flex-wrap: wrap;
      gap: 10px 18px;
      font-size: 13px;
      color: var(--text-soft);
    }
    .meta-grid a { color: #38BDF8; text-decoration: none; word-break: break-all; }
    .meta-grid a:hover { text-decoration: underline; }
    .print-btn {
      background: linear-gradient(135deg, #6366F1, #06B6D4);
      color: #FFFFFF;
      border: none;
      border-radius: 12px;
      padding: 11px 18px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }

    /* KPIs */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 26px;
    }
    .kpi-card {
      background: rgba(15, 23, 42, 0.78);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px 20px;
      break-inside: avoid;
    }
    .kpi-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .kpi-value {
      margin-top: 8px;
      font-size: 26px;
      font-weight: 800;
      color: #FFFFFF;
    }
    .kpi-sub { margin-top: 4px; font-size: 12px; color: var(--text-soft); }

    /* Sections */
    .section {
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 22px 24px;
      margin-bottom: 22px;
    }
    .section-title {
      margin: 0 0 4px;
      font-size: 18px;
      font-weight: 800;
      color: #FFFFFF;
    }
    .section-sub { margin: 0 0 18px; font-size: 13px; color: var(--muted); }

    /* Top 3 Podium */
    .podium-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      align-items: end;
      margin-bottom: 20px;
    }
    .podium-card {
      border-radius: 16px;
      padding: 18px;
      border: 1px solid var(--border);
      background: var(--surface-soft);
      break-inside: avoid;
    }
    .podium-gold {
      border-color: rgba(245, 158, 11, 0.55);
      background: linear-gradient(180deg, rgba(245, 158, 11, 0.16), rgba(15, 23, 42, 0.92));
      padding-top: 26px;
    }
    .podium-silver {
      border-color: rgba(203, 213, 225, 0.4);
      background: linear-gradient(180deg, rgba(203, 213, 225, 0.12), rgba(15, 23, 42, 0.9));
    }
    .podium-bronze {
      border-color: rgba(217, 119, 6, 0.45);
      background: linear-gradient(180deg, rgba(217, 119, 6, 0.12), rgba(15, 23, 42, 0.9));
    }
    .podium-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11px; margin-bottom: 10px; }
    .podium-badge { font-weight: 800; letter-spacing: 0.04em; color: #FDE68A; }
    .podium-silver .podium-badge { color: #E2E8F0; }
    .podium-bronze .podium-badge { color: #FDBA74; }
    .podium-team { margin: 0; font-size: 20px; font-weight: 800; color: #FFFFFF; }
    .podium-topic { margin: 6px 0 14px; font-size: 13px; color: var(--text-soft); min-height: 38px; }
    .podium-score-row { display: flex; justify-content: space-between; align-items: baseline; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 10px; }
    .podium-votes { font-size: 24px; font-weight: 800; color: #FFFFFF; }
    .podium-pct { font-size: 14px; font-weight: 700; color: #38BDF8; }

    /* SVG Bar Chart */
    .chart-wrap {
      background: rgba(7, 10, 18, 0.55);
      border: 1px solid rgba(255, 255, 255, 0.06);
      border-radius: 14px;
      padding: 12px;
      break-inside: avoid;
    }
    svg.bar-chart { width: 100%; height: auto; display: block; }
    .svg-team { fill: #F8FAFC; font-size: 13px; font-weight: 700; }
    .svg-sub { fill: #94A3B8; font-size: 11px; }
    .svg-track { fill: rgba(51, 65, 85, 0.55); }
    .svg-val { fill: #E2E8F0; font-size: 12px; font-weight: 700; font-family: ui-monospace, monospace; }

    /* Tables */
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td {
      padding: 11px 12px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.07);
      text-align: left;
      vertical-align: middle;
    }
    th {
      background: rgba(30, 41, 59, 0.72);
      color: #CBD5E1;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    tr { break-inside: avoid; }
    a { color: #38BDF8; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .badge.ok { background: rgba(16, 185, 129, 0.16); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.35); }
    .badge.err { background: rgba(244, 63, 94, 0.16); color: #FB7185; border: 1px solid rgba(244, 63, 94, 0.35); }

    .report-footer {
      text-align: center;
      font-size: 12px;
      color: var(--muted);
      margin-top: 24px;
    }

    @media (max-width: 820px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .podium-grid { grid-template-columns: 1fr; }
    }

    /* Print / Save PDF optimization */
    @page { size: A4 portrait; margin: 12mm; }
    @media print {
      body { background: #FFFFFF !important; color: #0F172A !important; padding: 0; }
      .no-print { display: none !important; }
      .report-header, .kpi-card, .section, .podium-card, .chart-wrap {
        background: #FFFFFF !important;
        border-color: #CBD5E1 !important;
        color: #0F172A !important;
        box-shadow: none !important;
      }
      h1, .section-title, .kpi-value, .podium-team, .podium-votes { color: #0F172A !important; }
      .muted, .kpi-label, .section-sub, .kpi-sub, .meta-grid, .podium-topic { color: #475569 !important; }
      .eyebrow { color: #3730A3 !important; background: #EEF2FF !important; border-color: #C7D2FE !important; }
      .podium-badge { color: #92400E !important; }
      .podium-pct, a { color: #0369A1 !important; }
      th { background: #F1F5F9 !important; color: #0F172A !important; border-bottom: 2px solid #CBD5E1 !important; }
      td { border-bottom-color: #E2E8F0 !important; color: #0F172A !important; }
      .svg-team, .svg-val { fill: #0F172A !important; }
      .svg-sub { fill: #475569 !important; }
      .svg-track { fill: #E2E8F0 !important; }
      .badge.ok { background: #ECFDF5 !important; color: #047857 !important; border-color: #A7F3D0 !important; }
      .badge.err { background: #FFF1F2 !important; color: #BE123C !important; border-color: #FECDD3 !important; }
      .section { break-inside: auto; }
      .podium-grid, .kpi-grid, .chart-wrap, tr { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="report-header">
      <div>
        <span class="eyebrow">AI Thực Chiến · Official Voting Report</span>
        <h1>Báo Cáo Kết Quả Bình Chọn Sản Phẩm Web</h1>
        <div class="meta-grid">
          <span><strong>Thời gian xuất:</strong> <span class="mono">${escapeHtml(generatedAt)} (ICT)</span></span>
          <span><strong>Cổng bình chọn:</strong> ${settings.votingOpen ? "Đang mở" : "Đã đóng"}</span>
          <span><strong>Hiển thị công khai:</strong> ${settings.hideResults ? "Đang ẩn (Blind Mode)" : "Công khai trực tiếp"}</span>
          ${
            sheetUrl
              ? `<span><strong>Nguồn Google Sheet:</strong> <a href="${escapeHtml(sheetUrl)}" target="_blank" rel="noopener noreferrer">CSV Export Link</a></span>`
              : ""
          }
        </div>
      </div>
      <button type="button" class="print-btn no-print" onclick="window.print()">In / Lưu PDF (Ctrl + P)</button>
    </header>

    <section class="kpi-grid" aria-label="Chỉ số tổng quan">
      <div class="kpi-card">
        <div class="kpi-label">Tổng sinh viên đăng ký</div>
        <div class="kpi-value mono">${stats.totalMembers}</div>
        <div class="kpi-sub">${stats.totalEligibleVoters} cử tri đủ điều kiện (có MSSV)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tổng nhóm dự thi</div>
        <div class="kpi-value mono">${stats.totalGroups}</div>
        <div class="kpi-sub">Đồng bộ trực tiếp từ Google Sheet</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Phiếu hợp lệ &amp; Tỷ lệ</div>
        <div class="kpi-value mono">${stats.totalVotes} <span style="font-size:16px;color:#38BDF8">(${stats.participationRate.toFixed(1)}%)</span></div>
        <div class="kpi-sub">Trên tổng ${stats.totalEligibleVoters} cử tri hợp lệ</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Gian lận bị chặn</div>
        <div class="kpi-value mono" style="color:#FB7185">${fraudStats.totalBlocked}</div>
        <div class="kpi-sub">Bảo vệ 4 lớp Anti-Cheating</div>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">1. Sân Khấu Top 3 Podium &amp; Biểu Đồ Tỷ Lệ Phiếu</h2>
      <p class="section-sub">Xếp hạng tổng hợp theo số phiếu hợp lệ từ toàn bộ sinh viên tham gia bình chọn.</p>
      <div class="podium-grid">${podiumHtml}</div>
      <div class="chart-wrap">
        <svg class="bar-chart" viewBox="0 0 ${svgWidth} ${svgHeight}" role="img" aria-label="Biểu đồ phần trăm phiếu bình chọn của các nhóm">
          <defs>
            <linearGradient id="grad-gold" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#F59E0B" />
              <stop offset="100%" stop-color="#FDE68A" />
            </linearGradient>
            <linearGradient id="grad-silver" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#94A3B8" />
              <stop offset="100%" stop-color="#E2E8F0" />
            </linearGradient>
            <linearGradient id="grad-bronze" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#C2410C" />
              <stop offset="100%" stop-color="#FDBA74" />
            </linearGradient>
            <linearGradient id="grad-primary" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#6366F1" />
              <stop offset="100%" stop-color="#22D3EE" />
            </linearGradient>
          </defs>
          ${svgBars}
        </svg>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">2. Bảng Xếp Hạng Chi Tiết Tất Cả Các Nhóm</h2>
      <p class="section-sub">Bao gồm khối nhóm, tên nhóm, tên đề tài, liên kết web demo sản phẩm, số phiếu và tỷ lệ phần trăm.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th class="center">Hạng</th>
              <th>Khối nhóm</th>
              <th>Tên nhóm</th>
              <th>Đề tài</th>
              <th>Link Web Demo</th>
              <th class="right">Số phiếu</th>
              <th class="right">Tỷ lệ %</th>
            </tr>
          </thead>
          <tbody>${rankingRowsHtml}</tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">3. Tổng Hợp Nỗ Lực Gian Lận Đã Bị Chặn</h2>
      <p class="section-sub">Thống kê theo mã lỗi bảo vệ chống gian lận được thực thi trực tiếp tại Backend.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mã lỗi</th>
              <th>Hành vi bị chặn</th>
              <th>Cơ chế phòng thủ</th>
              <th class="right">Số lượt</th>
            </tr>
          </thead>
          <tbody>${fraudBreakdownRows}</tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">4. Nhật Ký Audit Log Minh Bạch (${logs.length} bản ghi gần nhất)</h2>
      <p class="section-sub">Bản ghi không thể chỉnh sửa gồm cả các lượt bỏ phiếu hợp lệ và các lượt vi phạm bị từ chối.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>MSSV</th>
              <th>Họ và tên nhập</th>
              <th>Nhóm được bầu</th>
              <th>Kết quả</th>
            </tr>
          </thead>
          <tbody>${auditRowsHtml || '<tr><td colspan="5" class="muted center">Chưa có bản ghi Audit Log nào.</td></tr>'}</tbody>
        </table>
      </div>
    </section>

    <footer class="report-footer">
      Báo cáo tự động sinh bởi hệ thống AI Modern Voting — Standalone HTML (hoạt động 100% offline, tối ưu in ấn PDF qua Ctrl + P).
    </footer>
  </div>
</body>
</html>`;
}
