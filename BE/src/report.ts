import type { VotingDatabase } from "./db.js";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function generateHtmlReport(db: VotingDatabase): string {
  const leaderboard = db.getLeaderboard(true);
  const { logs, fraudStats } = db.getAdminAuditLogs({ limit: 200 });
  const settings = db.getSettings();
  const generatedAt = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
  });

  const rowsHtml = leaderboard.entries
    .map(
      (e) => `
      <tr>
        <td class="mono">#${e.rank ?? "-"}</td>
        <td><strong>${escapeHtml(e.teamName)}</strong><div class="sub">${escapeHtml(e.blockName)}</div></td>
        <td>${escapeHtml(e.topic || "Chưa cập nhật đề tài")}</td>
        <td>${
          e.demoUrl
            ? `<a href="${escapeHtml(e.demoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(e.demoUrl)}</a>`
            : `<span class="muted">—</span>`
        }</td>
        <td class="mono right"><strong>${e.voteCount ?? 0}</strong></td>
        <td class="mono right">${(e.percentage ?? 0).toFixed(1)}%</td>
      </tr>`
    )
    .join("");

  const auditRowsHtml = logs
    .slice(0, 80)
    .map(
      (l) => `
      <tr>
        <td class="mono">${escapeHtml(new Date(l.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }))}</td>
        <td class="mono">${escapeHtml(l.mssvRaw || l.mssvMasked || "—")}</td>
        <td>${escapeHtml(l.eventType)}</td>
        <td>${escapeHtml(l.targetTeamName || "—")}</td>
        <td><span class="badge ${l.outcome === "SUCCESS" ? "ok" : "err"}">${
          l.outcome === "SUCCESS" ? `HỢP LỆ · ${escapeHtml(l.receiptCode)}` : `BỊ CHẶN · ${escapeHtml(l.errorCode)}`
        }</span></td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Báo Cáo Kết Quả Bình Chọn — AI Thực Chiến</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #070A12; color: #F8FAFC; padding: 32px; line-height: 1.5; }
    .container { max-width: 1080px; margin: 0 auto; }
    h1 { font-size: 28px; margin: 0 0 6px; background: linear-gradient(90deg, #6366F1, #22D3EE); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    .meta { color: #94A3B8; font-size: 14px; margin-bottom: 24px; }
    .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-bottom: 28px; }
    .card { background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 16px; }
    .kpi-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: #94A3B8; }
    .kpi-value { font-size: 26px; font-weight: 700; margin-top: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    h2 { font-size: 18px; margin: 28px 0 12px; color: #E2E8F0; }
    table { width: 100%; border-collapse: collapse; background: rgba(15, 23, 42, 0.72); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; overflow: hidden; }
    th, td { padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,0.06); text-align: left; font-size: 14px; }
    th { background: rgba(30, 41, 59, 0.7); color: #CBD5E1; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .right { text-align: right; }
    .sub { font-size: 12px; color: #94A3B8; }
    .muted { color: #64748B; }
    a { color: #38BDF8; text-decoration: none; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; font-family: ui-monospace, monospace; }
    .badge.ok { background: rgba(16, 185, 129, 0.16); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.35); }
    .badge.err { background: rgba(244, 63, 94, 0.16); color: #FB7185; border: 1px solid rgba(244, 63, 94, 0.35); }
    @media print { body { background: #FFFFFF; color: #0F172A; } .card, table { background: #FFFFFF; border-color: #CBD5E1; } th { background: #F1F5F9; color: #0F172A; } }
  </style>
</head>
<body>
  <div class="container">
    <h1>Báo Cáo Bình Chọn Sản Phẩm Web — AI Thực Chiến</h1>
    <div class="meta">Xuất lúc: ${escapeHtml(generatedAt)} (ICT) · Cổng bình chọn: ${settings.votingOpen ? "Đang mở" : "Đã đóng"} · Chế độ ẩn kết quả: ${settings.hideResults ? "Đang bật" : "Đang công khai"}</div>
    <div class="kpis">
      <div class="card"><div class="kpi-label">Tổng phiếu hợp lệ</div><div class="kpi-value">${leaderboard.totalVotes} / ${leaderboard.totalEligibleVoters}</div></div>
      <div class="card"><div class="kpi-label">Tỷ lệ tham gia</div><div class="kpi-value">${leaderboard.participationRate.toFixed(1)}%</div></div>
      <div class="card"><div class="kpi-label">Số nhóm dự thi</div><div class="kpi-value">${leaderboard.entries.length}</div></div>
      <div class="card"><div class="kpi-label">Gian lận đã chặn</div><div class="kpi-value">${fraudStats.totalBlocked}</div></div>
    </div>
    <h2>1. Bảng Xếp Hạng Tổng Hợp</h2>
    <table>
      <thead><tr><th>Hạng</th><th>Nhóm</th><th>Đề tài</th><th>Link Web Demo</th><th class="right">Số phiếu</th><th class="right">Tỷ lệ</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <h2>2. Thống Kê Chống Gian Lận</h2>
    <div class="kpis">
      <div class="card"><div class="kpi-label">Tự vote nhóm mình</div><div class="kpi-value">${fraudStats.byErrorCode.SELF_VOTE_FORBIDDEN}</div></div>
      <div class="card"><div class="kpi-label">Vote trùng / Race</div><div class="kpi-value">${fraudStats.byErrorCode.ALREADY_VOTED}</div></div>
      <div class="card"><div class="kpi-label">Sai Họ tên / MSSV</div><div class="kpi-value">${fraudStats.byErrorCode.VOTER_NOT_FOUND}</div></div>
      <div class="card"><div class="kpi-label">Rate Limit / Đóng cổng</div><div class="kpi-value">${fraudStats.byErrorCode.RATE_LIMITED + fraudStats.byErrorCode.VOTING_CLOSED}</div></div>
    </div>
    <h2>3. Nhật Ký Audit Log Gần Nhất</h2>
    <table>
      <thead><tr><th>Thời gian</th><th>MSSV</th><th>Hành động</th><th>Nhóm đích</th><th>Trạng thái</th></tr></thead>
      <tbody>${auditRowsHtml || '<tr><td colspan="5" class="muted">Chưa có bản ghi nào.</td></tr>'}</tbody>
    </table>
  </div>
</body>
</html>`;
}
