# Design System & Stitch Handoff — AI Modern Voting (`Awards & Showcase`)

- **Stitch Project:** `AI Modern Voting — Awards & Showcase` (`projects/3821924489477857735`)
- **Shared Design System:** `Dark Luxury Glassmorphism — AI Modern Voting` (`assets/5606392177560893273`)
- **Reference SRS:** [docs/product/srs-voting-web.md](../product/srs-voting-web.md)
- **Reference Architecture:** [docs/architecture/voting-web.md](../architecture/voting-web.md)

---

## 1. Visual Tokens (Shared Across All 4 Screens)

| Token | Value | Usage |
|---|---|---|
| **Canvas (Deep Obsidian)** | `#070A12` | Main app background + subtle radial ambient Indigo/Cyan glows |
| **Glass Surface** | `rgba(15, 23, 42, 0.62)` + `backdrop-blur-xl` | Navbar, KPI cards, Team cards, Podium pedestals, Admin panels |
| **Hairline Border** | `1px solid rgba(255, 255, 255, 0.08)` | Default card/panel outline (`rgba(99, 102, 241, 0.45)` on hover) |
| **Primary Accent Gradient** | `#6366F1` → `#8B5CF6` → `#22D3EE` | Hero headline, active pills, primary CTA (`Bình chọn ngay`, `Xuất báo cáo HTML`), progress bars |
| **Live Open Status** | `#10B981` | Emerald pulse dot (`Đang mở`), verified voter shield, `HỢP LỆ` audit pills |
| **Own Team / Locked** | Frosted muted slate + subtle amber badge | `"Nhóm của bạn — Không thể tự vote"` disabled card & lock button |
| **Fraud / Blocked Alert** | `#F43F5E` | `SELF_VOTE_FORBIDDEN`, `ALREADY_VOTED`, `IDENTITY_MISMATCH`, `RATE_LIMITED` badges |
| **Top 3 Metallic Medals** | Gold `#F59E0B` · Silver `#CBD5E1` · Bronze `#D97706` | Podium #1, #2, #3 cards, badges, and progress accents |
| **Typography** | `Be Vietnam Pro` / `Plus Jakarta Sans` + `JetBrains Mono` | Vietnamese-safe UI copy + `tabular-nums` monospace for MSSV, vote counters & timestamps |
| **Accessibility** | WCAG AA ≥ 4.5:1 (`#F8FAFC` / `#CBD5E1` on dark) | Respect `prefers-reduced-motion` for all Framer Motion & confetti effects |

---

## 2. Downloaded Stitch Assets (`docs/design/`)

| # | Screen | Stitch Screen ID | Preview PNG | Design HTML |
|---|---|---|---|---|
| 1 | **Trang chủ Bình chọn (Desktop)** | `7da404a226bd46ee8c5e3c12f48c251e` | [01-voting-home-desktop.png](./01-voting-home-desktop.png) | [01-voting-home-desktop.html](./01-voting-home-desktop.html) |
| 2 | **Bảng Xếp Hạng Realtime (Desktop)** | `afc6f5e3731842739f6e1df195a803b9` | [02-leaderboard-realtime-desktop.png](./02-leaderboard-realtime-desktop.png) | [02-leaderboard-realtime-desktop.html](./02-leaderboard-realtime-desktop.html) |
| 3 | **Trang Quản trị `/admin` (Desktop)** | `3f98f27627314b0ba57ad073ac1cdb6c` | [03-admin-dashboard-desktop.png](./03-admin-dashboard-desktop.png) | [03-admin-dashboard-desktop.html](./03-admin-dashboard-desktop.html) |
| 4 | **Trang chủ Bình chọn Mobile (`375px`)** | `4e83c9ed6fed49a4bd387aa1c183d9eb` | [04-voting-home-mobile-375px.png](./04-voting-home-mobile-375px.png) | [04-voting-home-mobile-375px.html](./04-voting-home-mobile-375px.html) |

---

## 3. Frontend Implementation Handoff Notes

1. **Live Data Source of Truth:** The HTML mockups include sample project descriptions and vote numbers for visual layout. In production Next.js (`apps/web`), all team names, member lists (7 teams, 34 members, 33 eligible voters), and counts must come exclusively from the generated `voting-api` client (`GET /api/v1/teams`, `GET /api/v1/leaderboard`, SSE `/api/v1/events/leaderboard`).
2. **Admin Layout Polish (`03-admin-dashboard-desktop`):** When converting the `/admin` mockup into React/Tailwind components:
   - Give the two top toggle cards (`Mở/Đóng cổng` & `Chế độ ẩn kết quả`) a wider horizontal layout (`min-w-[220px]`) so labels stay on 1–2 lines cleanly.
   - Wrap the `Bảng Audit Log` and `Quản lý Link Web Demo` tables in `overflow-x-auto` with sufficient column widths so status badges (`BỊ CHẶN · SELF_VOTE_FORBIDDEN`) and topic inputs never clip.
   - Note: Also ensure the `"Xuất báo cáo HTML"` button is wired to generate a standalone printable HTML Gala Report (summary KPIs, final rankings, team demos, and masked/full audit trail) in addition to CSV audit export.
3. **Blind Mode Parity:** Remember that when `hide_results = true`, the backend omits per-team vote numbers from `/api/v1/leaderboard` and SSE payloads, so the Podium & Team Cards must hide per-team vote pills gracefully while keeping the event total counter live.
