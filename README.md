# Website Bình Chọn Sản Phẩm Web — AI Thực Chiến

Nền tảng bình chọn sản phẩm web thời gian thực cho cuộc thi **AI Thực Chiến** (npm workspaces `BE/` + `FE/`), đọc dữ liệu **chỉ đọc (Read-only)** từ Google Sheet CSV gốc của lớp, bảo vệ chống gian lận 4 lớp ở cả Frontend & Backend, giao diện Dark Luxury Glassmorphism (Framer Motion), trang quản trị `/admin` bảo mật Cookie `HttpOnly` và xuất báo cáo HTML độc lập.

## Tài liệu & Báo cáo

- **SRS / PRD:** [docs/product/srs-voting-web.md](docs/product/srs-voting-web.md)
- **Kiến trúc hệ thống (Node.js 24 + SQLite WAL + Next.js 15):** [docs/architecture/voting-web.md](docs/architecture/voting-web.md)
- **Thiết kế Stitch & Design System:** [docs/design/DESIGN_SYSTEM.md](docs/design/DESIGN_SYSTEM.md)
- **Báo cáo tổng kết dự án (Standalone HTML offline):** [docs/reports/final-report.html](docs/reports/final-report.html)
- **GitHub Project Board:** [Project #5](https://github.com/users/VectorNguyen/projects/5)

## Cấu trúc Workspace

- `BE/` (Port `4000`): Node.js 24 + TypeScript (`strict: true`) + Express + Zod + `node:sqlite` WAL (`UNIQUE(mssv_normalized)` + `CHECK(voter_group_id <> target_group_id)` + `BEGIN IMMEDIATE` chống race-condition) + Read-only Google Sheet CSV Syncer + SSE Stream + Standalone HTML Report (`GET /api/admin/report.html`).
- `FE/` (Port `3000`): Next.js 15 App Router + React 19 + TypeScript (`strict: true`) + Tailwind CSS v4 + Framer Motion + Lucide Icons + `canvas-confetti` + Sonner toast + proxy same-origin `/api/*` → `BACKEND_URL`.
- `e2e/`: Bộ kiểm thử tự động Playwright (`e2e/verify.mjs`, `e2e/verify-reports.mjs`) + ảnh chụp kiểm định Desktop `1440×900` & Mobile `375×812` tại `e2e/screenshots/`.

---

## Khởi chạy nhanh Local & Docker

### 1. Chạy phát triển Local (Node.js 24+)
```bash
npm install
npm run dev:be   # Terminal 1 — http://localhost:4000
npm run dev:fe   # Terminal 2 — http://localhost:3000
```

### 2. Chạy bằng Docker Compose
```bash
cp .env.example .env
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend Health: `http://localhost:4000/api/health`
- Admin Portal: `http://localhost:3000/admin` (mặc định dev: `admin` / `admin123456`)

### 3. Kiểm duyệt chất lượng
```bash
npm run typecheck   # BE + FE strict TypeScript
npm test            # BE (19 tests) + FE (6 tests)
npm run build       # Production build BE + FE
```

---

## Hướng dẫn Deploy lên Web thật (Vercel + Render)

Chỉ mất ~3 phút để lấy link Public cho cả lớp vào bình chọn:

### Bước 1 — Deploy Backend (`BE/`) lên Render
1. Đăng nhập [Render](https://render.com) → chọn **New → Blueprint** → kết nối repo `VectorNguyen/AI_MODERN-_VOTING`.
2. Render tự đọc file [`render.yaml`](render.yaml) (dùng `BE/Dockerfile`, vùng Singapore, gắn đĩa bền vững `/app/data` lưu `voting.db`, healthcheck `/api/health`).
3. Nhập biến mật khẩu `ADMIN_PASSWORD` (các biến `SESSION_SECRET`, `IP_HASH_SALT`, `GOOGLE_SHEET_CSV_URL`, `COOKIE_SECURE=true` đã cấu hình sẵn) → bấm **Apply**.
4. Chờ deploy xanh và copy URL backend, ví dụ: `https://ai-modern-voting-be.onrender.com`.

### Bước 2 — Deploy Frontend (`FE/`) lên Vercel
1. Đăng nhập [Vercel](https://vercel.com) → **Add New Project** → chọn repo `VectorNguyen/AI_MODERN-_VOTING`.
2. Đặt **Root Directory** = `FE` (Vercel tự nhận [`FE/vercel.json`](FE/vercel.json) vùng Singapore `sin1`).
3. Thêm đúng 1 biến môi trường:
   - `BACKEND_URL` = `https://ai-modern-voting-be.onrender.com` *(không có dấu `/` ở cuối)*.
4. Bấm **Deploy** → nhận link Public (vd: `https://ai-modern-voting.vercel.app`) và gửi cho cả lớp bình chọn!

> **Lưu ý an toàn:** Toàn bộ yêu cầu `/api/*` đi qua same-origin rewrite của Next.js sang Render nên Cookie `HttpOnly; Secure; SameSite=Lax` của `/admin` hoạt động mượt, và `BE/` chỉ đọc CSV từ Google Sheet — **tuyệt đối không sửa bảng đăng ký gốc của lớp**.
