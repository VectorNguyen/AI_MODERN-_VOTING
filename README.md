<div align="center">

# AI Showcase Voting

**Cổng bình chọn sản phẩm web & bảng xếp hạng thời gian thực dành cho Gala Trình Diễn Sản Phẩm — AI Thực Chiến**

[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Express](https://img.shields.io/badge/Express-Node_24-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://expressjs.com)
[![SQLite WAL](https://img.shields.io/badge/SQLite-WAL_+_Vercel_Blob-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://nodejs.org/api/sqlite.html)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)

[**Giao diện sản phẩm**](#giao-diện-sản-phẩm) · [**Chống gian lận 4 lớp**](#hệ-thống-chống-gian-lận-4-lớp) · [**Kiến trúc**](#kiến-trúc-hệ-thống) · [**API Reference**](#api-reference) · [**Cài đặt & Deploy**](#khởi-chạy-cục-bộ--docker)

</div>

---

## Tổng quan

**AI Showcase Voting** là nền tảng bình chọn sản phẩm web thời gian thực được thiết kế theo phong cách **Dark Luxury Glassmorphism** (kết hợp **Framer Motion** & `canvas-confetti`). Hệ thống đọc danh sách nhóm và sinh viên ở chế độ **chỉ đọc (Read-Only)** từ Google Sheet CSV gốc của lớp, bảo vệ phiếu bầu bằng cơ chế chống gian lận 4 lớp ở cả Frontend & Backend, phát trực tiếp bảng xếp hạng qua **Server-Sent Events (SSE)** và cho phép quản trị viên xuất **báo cáo HTML độc lập (offline)**.

### Tính năng nổi bật

- **Cổng bình chọn trực quan (`/`):** Xác thực danh tính cử tri theo cặp `Họ tên + MSSV`, tìm kiếm theo tên nhóm / đề tài / thành viên, truy cập trực tiếp link web demo của từng đội, xác nhận bỏ phiếu kèm biên lai mã hóa (`ATC-XXXXXXXX`) và hiệu ứng chúc mừng.
- **Bảng xếp hạng Gala thời gian thực (`/leaderboard`):** Sân khấu **Top 3 Vinh Danh** (Quán quân, Á quân, Quý quân), danh sách toàn bộ đội thi cập nhật tức thì qua **SSE Stream**, kèm **Nhật ký bình chọn công khai** tự động che một phần MSSV (ví dụ `SE18****46`) để vừa minh bạch vừa bảo vệ danh tính cử tri.
- **Trung tâm điều hành & giám sát (`/admin`):** Đăng nhập bảo mật bằng **Cookie `HttpOnly; SameSite=Lax`**, đóng/mở cổng bình chọn, bật/tắt chế độ ẩn kết quả tạo kịch tính trước giờ trao giải, đồng bộ lại Google Sheet mà vẫn bảo toàn ghi đè link demo, theo dõi thống kê & Audit Log mọi nỗ lực gian lận, và tải báo cáo tổng kết HTML độc lập.
- **Hai chế độ triển khai linh hoạt:** Chạy Full-Stack (`FE/` Next.js + `BE/` Express & SQLite WAL trên Docker/Render) **hoặc** chạy **100% Standalone trên Vercel** (`FE/` Next.js tích hợp sẵn API route + `@vercel/blob`).

---

## Giao diện sản phẩm

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <b>Cổng Bình Chọn &amp; Danh Sách Đội Thi (<code>/</code>)</b><br/>
      <img src="e2e/screenshots/01-home-desktop-initial.png" alt="Trang chủ bình chọn sản phẩm web AI Thực Chiến" width="100%" />
    </td>
    <td width="50%" align="center" valign="top">
      <b>Bảng Xếp Hạng Realtime SSE &amp; Sân Khấu Top 3 (<code>/leaderboard</code>)</b><br/>
      <img src="e2e/screenshots/04-leaderboard-desktop.png" alt="Bảng xếp hạng bình chọn trực tiếp" width="100%" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <b>Trung Tâm Điều Hành, Giám Sát Audit Log &amp; Xuất Báo Cáo (<code>/admin</code>)</b><br/>
      <img src="e2e/screenshots/05-admin-desktop.png" alt="Trang quản trị Admin Console và Audit Log" width="88%" />
    </td>
  </tr>
</table>

---

## Hệ thống chống gian lận 4 lớp

| Lớp bảo vệ | Cơ chế thực thi | Hành vi bị chặn |
|---|---|---|
| **1. Xác thực danh sách lớp** | Chuẩn hóa Unicode tiếng Việt + đối chiếu chính xác cặp `Họ tên + MSSV` từ Google Sheet CSV (Read-Only) | Giả mạo danh tính hoặc nhập sai cặp Họ tên / MSSV (`VOTER_NOT_FOUND`) |
| **2. Chặn tự bình chọn nhóm mình** | Kiểm tra ở UI, Service và ràng buộc cứng DB `CHECK(voter_group_id <> target_group_id)` | Thành viên bình chọn cho chính đội của mình (`SELF_VOTE_FORBIDDEN`) |
| **3. Chống bỏ phiếu trùng & Race-condition** | Ràng buộc `UNIQUE(mssv_normalized)` kết hợp transaction `BEGIN IMMEDIATE` trên SQLite WAL | Bỏ phiếu lần 2 hoặc gửi nhiều request song song cùng lúc (`ALREADY_VOTED`) |
| **4. Rate Limiting & Audit Trail** | Giới hạn tần suất theo IP băm (`IP_HASH_SALT`) cho `/verify` và `/votes`, kiểm tra trạng thái cổng `votingOpen`, lưu toàn bộ dấu vết vào Audit Log | Spam request (`RATE_LIMITED`) hoặc gửi phiếu khi cổng đã đóng (`VOTING_CLOSED`) |

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
  User["Cử tri / Ban tổ chức\n(Desktop & Mobile)"] --> FE["FE/ — Next.js 15 App Router\nReact 19 · Tailwind v4 · Framer Motion"]

  FE -->|"Chế độ Full-Stack\n(khi cấu hình BACKEND_URL)"| BE["BE/ — Express + Node.js 24\nSQLite WAL · SSE Stream · Rate Limiter"]
  BE --> DB[("voting.db\nSQLite WAL")]
  BE -->|"Read-Only CSV Sync"| SHEET["Google Sheet CSV\n(Danh sách lớp gốc)"]

  FE -.->|"Chế độ Standalone Vercel\n(khi không đặt BACKEND_URL)"| BLOB[("@vercel/blob\nNext.js API Route")]
  BLOB -.->|"Read-Only CSV Sync"| SHEET
```

---

## API Reference

| Nhóm | Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|---|
| **System** | `GET` | `/api/health` | Public | Kiểm tra trạng thái máy chủ và database |
| **Voting** | `GET` | `/api/groups` | Public | Lấy danh sách nhóm thi, thành viên, link demo & thống kê tổng quan |
| **Voting** | `POST` | `/api/voter/verify` | Public | Xác thực cặp `fullName` + `mssv` trước khi bình chọn |
| **Voting** | `POST` | `/api/votes` | Public (Verified) | Ghi nhận phiếu bầu hợp lệ (chống trùng & tự vote) và trả mã biên lai |
| **Realtime** | `GET` | `/api/leaderboard` | Public | Lấy dữ liệu bảng xếp hạng hiện tại và nhật ký minh bạch (che MSSV) |
| **Realtime** | `GET` | `/api/leaderboard/stream` | Public | Kênh **Server-Sent Events (SSE)** đẩy cập nhật bảng xếp hạng tức thời |
| **Admin Auth** | `POST` | `/api/admin/login` | Public | Đăng nhập quản trị viên, cấp phiên Cookie `HttpOnly` |
| **Admin Auth** | `POST` | `/api/admin/logout` | Public | Đăng xuất và xóa Cookie phiên quản trị |
| **Admin Auth** | `GET` | `/api/admin/session` | Public | Kiểm tra trạng thái phiên đăng nhập quản trị |
| **Admin** | `GET` | `/api/admin/overview` | Admin | Tổng quan số phiếu, cảnh báo dữ liệu Google Sheet, thống kê gian lận bị chặn |
| **Admin** | `POST` | `/api/admin/sync-sheet` | Admin | Đồng bộ lại dữ liệu từ Google Sheet CSV (chỉ đọc, giữ nguyên override) |
| **Admin** | `PATCH` | `/api/admin/settings` | Admin | Bật/tắt cổng bình chọn (`votingOpen`) và chế độ ẩn kết quả (`hideResults`) |
| **Admin** | `PATCH` | `/api/admin/groups/:id` | Admin | Cập nhật tên đề tài / link web demo HTTPS cho từng nhóm |
| **Admin** | `GET` | `/api/admin/audit-logs` | Admin | Xem & lọc lịch sử toàn bộ lượt bình chọn hợp lệ và nỗ lực gian lận |
| **Admin** | `GET` | `/api/admin/report.html` | Admin | Xuất báo cáo tổng kết cuộc thi định dạng HTML độc lập (mở offline) |

---

## Khởi chạy cục bộ & Docker

### 1. Chạy phát triển Local (Node.js 24+)

```bash
git clone https://github.com/VectorNguyen/ai-showcase-voting.git
cd ai-showcase-voting
npm install
cp .env.example .env

# Chạy song song BE (port 4000) và FE (port 3000)
npm run dev

# Hoặc chạy tách riêng 2 terminal:
npm run dev:be   # http://localhost:4000
npm run dev:fe   # http://localhost:3000
```

- **Trang bình chọn:** `http://localhost:3000`
- **Bảng xếp hạng:** `http://localhost:3000/leaderboard`
- **Trang quản trị:** `http://localhost:3000/admin` *(mặc định dev: `admin` / `admin123456`)*
- **Backend Health:** `http://localhost:4000/api/health`

### 2. Chạy bằng Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

---

## Hướng dẫn Deploy Production

### Cách A — Full-Stack: Render (`BE/` SQLite WAL) + Vercel (`FE/`) *(Khuyên dùng cho SSE Realtime)*

1. **Deploy Backend (`BE/`) lên Render:**
   - Truy cập [Render](https://render.com) → **New → Blueprint** → chọn repo `VectorNguyen/ai-showcase-voting`.
   - Render tự đọc [`render.yaml`](render.yaml) (sử dụng `BE/Dockerfile`, vùng Singapore, gắn Persistent Disk `/app/data` lưu `voting.db`, healthcheck `/api/health`).
   - Điền biến `ADMIN_PASSWORD` (các biến `SESSION_SECRET`, `IP_HASH_SALT`, `GOOGLE_SHEET_CSV_URL`, `COOKIE_SECURE=true` đã được cấu hình sẵn) → nhấn **Apply**.
   - Lưu lại URL backend (ví dụ `https://ai-modern-voting-be.onrender.com`).

2. **Deploy Frontend (`FE/`) lên Vercel:**
   - Truy cập [Vercel](https://vercel.com/new) → Import repo `VectorNguyen/ai-showcase-voting`.
   - Đặt **Root Directory** = `FE` (tự động nhận [`FE/vercel.json`](FE/vercel.json) vùng Singapore `sin1`).
   - Thêm biến môi trường:
     - `BACKEND_URL` = `https://<your-render-service>.onrender.com` *(không có dấu `/` ở cuối)*
   - Nhấn **Deploy**. Toàn bộ `/api/*` sẽ được proxy same-origin sang Render nên Cookie `HttpOnly; Secure; SameSite=Lax` của `/admin` hoạt động liền mạch.

### Cách B — 100% Standalone trên Vercel (`FE/` + Vercel Blob)

Nếu chỉ muốn deploy duy nhất 1 project trên Vercel (không cần Render):
1. Import repo `VectorNguyen/ai-showcase-voting` trên Vercel với **Root Directory** = `FE`.
2. **Không** đặt `BACKEND_URL` — Next.js sẽ tự dùng built-in API route (`FE/src/app/api/[...path]/route.ts`) kết hợp **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`).
3. Thiết lập `ADMIN_PASSWORD`, `SESSION_SECRET`, `GOOGLE_SHEET_CSV_URL`, và gắn Vercel Blob Store trong Project Settings → nhấn **Deploy**.

---

## Kiểm thử & Xác minh chất lượng

```bash
npm run typecheck   # Strict TypeScript cho cả BE/ và FE/
npm test            # Vitest: BE (19 tests: anti-cheating, CSV, normalizer, API) + FE (6 UI tests)
npm run build       # Production build BE/ và FE/
```

Bộ kiểm thử đầu-cuối Playwright (`e2e/verify.mjs`, `e2e/verify-reports.mjs`) tự động chụp ảnh kiểm định trên cả **Desktop `1440×900`** và **Mobile `375×812`**, lưu tại [`e2e/screenshots/`](e2e/screenshots/).

---

## Cấu trúc Workspace

```text
ai-showcase-voting/
├── BE/                     # Express + TypeScript + node:sqlite WAL + Read-only Sheet Sync + SSE + HTML Report
│   ├── src/                # app.ts, db.ts, auth.ts, csv-parser.ts, normalizer.ts, rate-limiter.ts, sheet-sync.ts, report.ts
│   ├── tests/              # 19 Vitest suites (anti-cheating, admin-and-api, csv-parser, normalizer)
│   └── Dockerfile
├── FE/                     # Next.js 15 App Router + React 19 + Tailwind CSS v4 + Framer Motion
│   ├── src/app/            # /, /leaderboard, /admin, /api/[...path] (Vercel Blob standalone)
│   ├── src/components/     # Navbar, VoterVerifyBar, TeamCard, VoteConfirmModal, LeaderboardPodium, AdminConsole
│   ├── tests/              # Vitest + Testing Library UI component tests
│   ├── vercel.json
│   └── Dockerfile
├── e2e/                    # Playwright verification scripts & Desktop/Mobile evidence screenshots
├── docs/                   # SRS/PRD, Architecture, Stitch Design System & Offline Final HTML Report
├── docker-compose.yml      # One-command full-stack container orchestration
└── render.yaml             # Render Blueprint for BE/ persistent disk deployment
```

---

## Tài liệu & Báo cáo

- **Đặc tả yêu cầu (SRS / PRD):** [docs/product/srs-voting-web.md](docs/product/srs-voting-web.md)
- **Kiến trúc hệ thống:** [docs/architecture/voting-web.md](docs/architecture/voting-web.md)
- **Hệ thống thiết kế (Stitch & Design System):** [docs/design/DESIGN_SYSTEM.md](docs/design/DESIGN_SYSTEM.md)
- **Báo cáo tổng kết độc lập (HTML Offline):** [docs/reports/final-report.html](docs/reports/final-report.html)
- **GitHub Project Board:** [Project #5](https://github.com/users/VectorNguyen/projects/5)
