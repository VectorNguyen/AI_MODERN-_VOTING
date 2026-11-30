# Website Bình Chọn Sản Phẩm Web — AI Thực Chiến

Nền tảng bình chọn sản phẩm web theo thời gian thực cho cuộc thi **AI Thực Chiến**, đồng bộ dữ liệu trực tiếp từ Google Sheet, bảo vệ chống gian lận đa tầng ở cả Frontend & Backend, cùng giao diện Dark Glassmorphism hiện đại (Framer Motion).

## Tài liệu thiết kế & Đặc tả

- **SRS / PRD:** [docs/product/srs-voting-web.md](docs/product/srs-voting-web.md)
- **Thiết kế kiến trúc:** [docs/architecture/voting-web.md](docs/architecture/voting-web.md)
- **GitHub Project Board:** [Project #5](https://github.com/users/VectorNguyen/projects/5)
- **Quy trình áp dụng:** `open-sdlc-skills` (`Product: Define`, `Architect: Design`, `PM: Sprint Delivery`)

## Stack chính

- **API Contract:** Protobuf v3 (`proto/voting/v1/voting.proto`) + `grpc-gateway` + generated OpenAPI / TypeScript client + Zod
- **Backend:** Go 1.23 + PostgreSQL 16 (`sqlc`, `UNIQUE(mssv_normalized)` + `CHECK(voter_team_id <> target_team_id)`) + SSE Hub
- **Frontend:** Next.js 15 + React 19 + TypeScript (`strict: true`) + Tailwind CSS + Framer Motion + `canvas-confetti`
- **Packaging:** Multi-stage Dockerfiles + `docker-compose.yml`
