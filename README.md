# Website Bình Chọn Sản Phẩm Web — AI Thực Chiến

Nền tảng bình chọn sản phẩm web thời gian thực cho cuộc thi **AI Thực Chiến** (npm workspaces `BE/` + `FE/`), đồng bộ dữ liệu trực tiếp từ Google Sheet CSV, bảo vệ chống gian lận đa tầng ở cả Frontend & Backend, giao diện Dark Luxury Glassmorphism (Framer Motion), và trang quản trị `/admin` bảo mật bằng Cookie `HttpOnly`.

## Tài liệu & Thiết kế

- **SRS / PRD:** [docs/product/srs-voting-web.md](docs/product/srs-voting-web.md)
- **Kiến trúc hệ thống:** [docs/architecture/voting-web.md](docs/architecture/voting-web.md)
- **Thiết kế Stitch & Design System:** [docs/design/DESIGN_SYSTEM.md](docs/design/DESIGN_SYSTEM.md)
- **GitHub Project Board:** [Project #5](https://github.com/users/VectorNguyen/projects/5)

## Cấu trúc Workspace

- `BE/`: Node.js 24 + TypeScript (`strict: true`) + Express + Zod + `node:sqlite` (WAL + `UNIQUE(mssv_normalized)` + `CHECK(voter_group_id <> target_group_id)` + `BEGIN IMMEDIATE` chống race-condition) + SSE real-time stream + báo cáo HTML.
- `FE/`: Next.js 15 App Router + React 19 + TypeScript (`strict: true`) + Tailwind CSS v4 + Framer Motion + Lucide Icons + `canvas-confetti` + Sonner toast + proxy same-origin `/api/*` → `BE/`.
- `e2e/`: Bộ kiểm thử tự động Playwright (`e2e/verify.mjs`) + ảnh chụp kiểm định Desktop `1440×900` & Mobile `375×812` tại `e2e/screenshots/`.

## Khởi chạy nhanh

### 1. Chạy bằng Docker Compose
```bash
cp .env.example .env
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:4000/api/health`
- Admin Portal: `http://localhost:3000/admin` (mặc định dev: `admin` / `admin123456`)

### 2. Chạy phát triển Local (Node.js ≥ 22.14 / 24+)
```bash
npm install
npm run dev:be   # Terminal 1 — http://localhost:4000
npm run dev:fe   # Terminal 2 — http://localhost:3000
```

### 3. Kiểm duyệt chất lượng
```bash
npm run typecheck   # BE + FE strict TypeScript
npm test            # BE (18 tests) + FE (5 tests)
npm run build       # Production build BE + FE
```
