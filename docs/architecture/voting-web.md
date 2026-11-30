# Design: Website Bình Chọn Sản Phẩm Web AI Thực Chiến

**Date:** 2026-11-30
**Status:** accepted (implemented & verified)
**Stack:** npm workspaces (`BE/` + `FE/`) + Docker Compose (Vercel + Render ready); Node.js 24 + TypeScript 5.8 (`strict`) + Express + Zod + `node:sqlite` (WAL) / Next.js 15 + React 19 + Tailwind CSS v4 + Framer Motion
**Related SRS:** [srs-voting-web.md](../product/srs-voting-web.md)
**Design System & Stitch Screens:** [DESIGN_SYSTEM.md](../design/DESIGN_SYSTEM.md)

---

## 1. Problem

Cuộc thi **AI Thực Chiến** cần một website bình chọn sản phẩm web chạy ổn định ngay trên môi trường phát triển thực tế (Windows có sẵn Node.js, npm, Git, Docker — không yêu cầu cài đặt thêm Go hay PostgreSQL server), đồng bộ dữ liệu đăng ký **chỉ đọc (Read-only)** từ Google Sheet CSV thực tế (có ô gộp `Khối nhóm` và dữ liệu chưa đồng nhất), bảo đảm tuyệt đối **4 lớp chống gian lận** ở cả Frontend lẫn Backend, cập nhật bảng xếp hạng thời gian thực (SSE), hỗ trợ xuất báo cáo HTML độc lập (`@media print` in PDF đẹp), và sẵn sàng deploy ra link public cho cả lớp bình chọn qua **Vercel + Render**.

---

## 2. Design

Hệ thống tổ chức theo mô hình **2 workspace tách biệt rõ ràng** trong npm workspaces:
1. **`BE/` (Port `4000` — Node.js 24 + TypeScript strict + Express + Zod + `node:sqlite`):**
   - Toàn bộ nghiệp vụ chống gian lận, giao dịch bỏ phiếu nguyên tử (`BEGIN IMMEDIATE`), đồng bộ Google Sheet CSV chỉ đọc (HTTP `GET`), luồng SSE thời gian thực (`/api/leaderboard/stream`), xác thực quản trị bằng Cookie `HttpOnly`, và bộ sinh báo cáo HTML độc lập (`/api/admin/report.html`).
   - Lưu trữ bền vững trong SQLite tích hợp sẵn của Node.js (`node:sqlite` chế độ WAL) tách biệt hoàn toàn với Google Sheet gốc — tuyệt đối không bao giờ ghi đè bảng đăng ký của lớp.
2. **`FE/` (Port `3000` — Next.js 15 App Router + React 19 + TypeScript strict + Tailwind CSS v4 + Framer Motion):**
   - Giao diện Dark Luxury Glassmorphism bám sát 4 màn hình Stitch tại `docs/design/` (`Be Vietnam Pro` + `JetBrains Mono` với `subsets: ["latin", "vietnamese"]`).
   - Cấu hình rewrite same-origin `/api/*` → `${BACKEND_URL || BE_INTERNAL_URL || "http://127.0.0.1:4000"}/api/*` trong `FE/next.config.ts` để Cookie `HttpOnly; SameSite=Lax` hoạt động mượt cả local, Docker Compose lẫn khi deploy Vercel + Render.

### 2.1. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart TD
    Browser["Browser (Desktop 1440px / Mobile 375px)<br/>Cookie HttpOnly Same-Origin"]
    FE["FE/ — Next.js 15 + React 19 (Port 3000)<br/>Dark Luxury Glassmorphism + Framer Motion<br/>Proxy /api/* → BACKEND_URL"]
    BE["BE/ — Node.js 24 + Express + Zod (Port 4000)<br/>4-Layer Anti-Cheating + Rate Limiter + HttpOnly Auth"]
    Sync["SheetSyncService (Read-Only HTTP GET)<br/>Header B5:G5 + Forward-Fill + NFC"]
    SSE["SSE Hub<br/>/api/leaderboard/stream"]
    Report["Standalone HTML Report<br/>/api/admin/report.html"]
    DB[("node:sqlite (WAL)<br/>BE/data/voting.db<br/>UNIQUE(mssv) + CHECK(self≠target)")]
    Sheet["Google Sheet CSV Export (Read-Only)<br/>gid=0"]

    Browser -->|"HTTPS / Same-Origin"| FE
    FE -->|"Rewrite /api/*"| BE
    BE --> DB
    BE --> SSE
    BE --> Report
    SSE -->|"text/event-stream"| Browser
    BE -->|"Boot & Admin Sync"| Sync
    Sync -->|"HTTP GET CSV (Never Writes)"| Sheet
    Sync -->|"Upsert Groups/Members<br/>Preserves Votes & Overrides"| DB
```

### 2.2. Luồng bỏ phiếu chống gian lận 4 lớp & cập nhật Real-time

```mermaid
sequenceDiagram
    actor Voter as Sinh viên (Browser)
    participant FE as FE/ (Next.js 15)
    participant BE as BE/ (Express + SQLite)
    participant SSE as SSE Hub

    Voter->>FE: Nhập Họ và tên + MSSV
    FE->>BE: POST /api/voter/verify
    BE->>BE: Rate Limit + Unicode NFC + Trim/Collapse + Uppercase MSSV
    alt Không khớp cặp (Họ tên, MSSV) hợp lệ
        BE->>BE: Ghi audit_logs (VOTER_NOT_FOUND)
        BE-->>FE: 403 VOTER_NOT_FOUND
    else Khớp hợp lệ
        BE-->>FE: 200 { groupId, blockName, teamName, alreadyVoted }
        FE-->>Voter: Khóa nút vote nhóm mình ("Nhóm của bạn — Không thể tự vote")
    end

    Voter->>FE: Chọn nhóm khác & xác nhận Modal
    FE->>BE: POST /api/votes { fullName, mssv, targetGroupId }
    Note over BE: Tuyệt đối BỎ QUA mọi voterGroupId do FE gửi
    BE->>BE: BEGIN IMMEDIATE (SQLite Atomic Transaction)
    alt Cổng đóng / Sai danh tính / Tự vote nhóm mình
        BE->>BE: Ghi audit_logs (VOTING_CLOSED / VOTER_NOT_FOUND / SELF_VOTE_FORBIDDEN)
        BE->>BE: COMMIT
        BE-->>FE: 403 Error Code
    else Hợp lệ
        BE->>BE: INSERT OR IGNORE INTO votes (UNIQUE mssv_normalized + CHECK self≠target)
        alt changes === 0 (Đã vote hoặc Race Condition)
            BE->>BE: Ghi audit_logs (ALREADY_VOTED)
            BE->>BE: COMMIT
            BE-->>FE: 409 ALREADY_VOTED
        else changes === 1
            BE->>BE: Ghi audit_logs (SUCCESS + receiptCode ATC-XXXXXXXX)
            BE->>BE: COMMIT
            BE->>SSE: Broadcast Leaderboard Snapshot (tôn trọng hideResults)
            BE-->>FE: 201 VoteReceipt
            FE-->>Voter: Pháo giấy Confetti + Thẻ Biên nhận + Khóa nút vote
        end
    end
```

### 2.3. Mô hình dữ liệu SQLite (`BE/src/db.ts`)

- `app_settings (id = 1)`: `voting_open`, `hide_results`, `last_synced_at`, `last_sync_warnings_json`.
- `groups`: `id` (slug ổn định từ `Khối nhóm` như `nhom-1`), `block_name`, `sort_order`, `team_name`, `topic`, `topic_overridden`, `description`, `demo_url`, `is_active`.
- `members`: `group_id`, `slot_label`, `full_name`, `full_name_normalized`, `mssv`, `mssv_normalized UNIQUE`, `is_eligible_voter`.
- `votes`: `mssv_normalized TEXT NOT NULL UNIQUE`, `voter_group_id`, `target_group_id`, `receipt_code TEXT NOT NULL UNIQUE`, `CHECK (voter_group_id <> target_group_id)`.
- `audit_logs`: Append-only lưu cả `SUCCESS` lẫn `REJECTED` (`event_type`, `outcome`, `error_code`, `mssv_masked`, `mssv_raw`, `full_name_input`, `target_group_id`, `receipt_code`, `ip_hash`, `user_agent`, `created_at`).

**Bảo toàn dữ liệu khi đồng bộ lại Google Sheet:**
- `POST /api/admin/sync-sheet` chỉ thực hiện `UPSERT` trên bảng `groups` (nhóm bị gỡ khỏi Sheet chỉ đánh dấu `is_active = 0`, không xóa) và cập nhật danh sách `members`.
- Toàn bộ bản ghi trong bảng `votes`, `audit_logs`, cùng `demo_url`, `description`, và `topic` đã được Admin chỉnh tay được bảo toàn 100%.

### 2.4. Deployment Shape (Local, Docker Compose & Public Vercel + Render)

- **Local dev:** `npm install` → `npm run dev:be` (4000) & `npm run dev:fe` (3000).
- **Docker Compose:** `BE/Dockerfile` + `FE/Dockerfile` (multi-stage `node:24-alpine`, non-root user, healthchecks) + `docker-compose.yml` với persistent volume `voting_data:/app/data`.
- **Public Cloud Deploy (link cho cả lớp bình chọn):**
  - **Backend (`BE/`):** `render.yaml` deploy trực tiếp lên **Render** bằng `BE/Dockerfile` kèm Persistent Disk `/app/data`, tự cấu hình healthcheck `/api/health` và `COOKIE_SECURE=true`.
  - **Frontend (`FE/`):** `FE/vercel.json` deploy trực tiếp lên **Vercel** (Root Directory = `FE`, gắn biến môi trường `BACKEND_URL=https://<service>.onrender.com`).

---

## 3. Language Choices

| Component | Language | Why this one | Type gate in CI |
|---|---|---|---|
| `BE/` (`@ai-voting/be`) | **TypeScript 5.8 (Node.js 24)** | Chạy 100% nguyên bản trên Windows/Linux/Docker có sẵn Node.js (không cần Go/PostgreSQL), tích hợp `node:sqlite` (WAL + `BEGIN IMMEDIATE`) và xác thực biên mạng bằng `zod`. | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) + `vitest run` + `tsc -p tsconfig.build.json` |
| `FE/` (`@ai-voting/fe`) | **TypeScript 5.8 (Next.js 15 / React 19)** | Ngôn ngữ bắt buộc cho trình duyệt; chia sẻ mô hình dữ liệu & xác thực toàn bộ API/SSE response bằng `zod`, không có `any` hay ép kiểu `as`. | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) + `vitest run` + `next build` |

---

## 4. Contracts (REST + SSE + Standalone HTML)

Mọi payload vào/ra tại ranh giới `FE ↔ BE` đều được parse ở runtime bằng **Zod** (`BE/src/app.ts` & `FE/src/lib/types.ts`):

- **Public:**
  - `GET  /api/health` — kiểm tra sức khỏe & trạng thái đồng bộ
  - `GET  /api/groups` — danh sách nhóm + thành viên + thống kê (cache 60s)
  - `POST /api/voter/verify` — xác thực `(fullName, mssv)` trả nhóm của cử tri & trạng thái đã vote
  - `POST /api/votes` — bỏ phiếu nguyên tử 4 lớp chống gian lận, trả `receiptCode` (`ATC-XXXXXXXX`)
  - `GET  /api/leaderboard` & `GET /api/leaderboard/stream` (SSE) — bảng xếp hạng real-time (tôn trọng `hideResults` ở tầng BE)
- **Admin (Cookie `HttpOnly; SameSite=Lax`):**
  - `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/session`
  - `GET  /api/admin/overview`, `POST /api/admin/sync-sheet`, `PATCH /api/admin/settings`
  - `PATCH /api/admin/groups/:id` (validate `http(s)://`, chặn `javascript:`/`data:`)
  - `GET  /api/admin/audit-logs`
  - `GET  /api/admin/report.html` (`?preview=1` inline hoặc `attachment; filename="ai-modern-voting-report-YYYYMMDD-HHmm.html"`)

---

## 5. Test Strategy (Implemented & Passing)

- **`BE/tests/` (`vitest` + `supertest`, 18+ tests):**
  - `normalizer.test.ts`: NFC/NFD tiếng Việt, khoảng trắng thừa, case-insensitive MSSV, mask `SE20****38`, chặn URL XSS.
  - `csv-parser.test.ts`: Fixture CSV thật của cuộc thi (7 nhóm, 34 thành viên, forward-fill, bỏ cột `I–K`, phát hiện `MISSING_MSSV`, `MISSING_NAME`, `DUPLICATE_MSSV`).
  - `anti-cheating.test.ts`: `403 VOTER_NOT_FOUND`, `403 SELF_VOTE_FORBIDDEN` (kể cả khi giả mạo `voterGroupId`), **10 request song song đồng thời** (`1 × 201`, `9 × 409 ALREADY_VOTED`), `403 VOTING_CLOSED`, `429 RATE_LIMITED`.
  - `admin-and-api.test.ts`: Cookie `HttpOnly`, bảo toàn phiếu bầu & chỉnh sửa Admin khi Sync lại Google Sheet, Blind Mode ẩn dữ liệu ở tầng API, `GET /api/admin/report.html` (`401` unauth, `200 text/html` inline/attachment).
- **`FE/tests/` (`vitest` + `@testing-library/react`, 6 tests):**
  - Trạng thái khóa tự vote trên `TeamCard`, cổng đóng, `VoterVerifyBar`, `LeaderboardPodium` Blind Mode, và 2 nút Xem trước / Tải Báo cáo HTML trên `AdminConsole`.
- **Playwright E2E & Visual Audit (`e2e/verify.mjs` & `e2e/verify-reports.mjs`):**
  - Chạy thật `BE` + `FE` ở Desktop `1440×900` và Mobile `375×812`: 0 console error, 0 pageerror, 0 hydration warning, `scrollWidth <= innerWidth`, kiểm chứng đầy đủ luồng chống gian lận & mở trực tiếp cả 2 file báo cáo HTML.

---

## 6. Deviations from the Default Stack (ADR)

| Deviation | Lý do kỹ thuật & vận hành | Ranh giới cô lập |
|---|---|---|
| **Dùng Node.js 24 + TypeScript + `node:sqlite` thay cho Go + Protobuf/gRPC + PostgreSQL** | Môi trường đích (Windows local dev) có sẵn Node.js/npm/Docker nhưng không cài Go; Node 24 tích hợp sẵn `node:sqlite` WAL (không cần cài PostgreSQL hay biên dịch native C++), triển khai được miễn phí/nhẹ trên 1 service Render + 1 service Vercel và dùng chung 1 ngôn ngữ TypeScript strict + Zod xuyên suốt cả `BE/` và `FE/`. | Toàn bộ persistence cô lập trong `BE/src/db.ts` (dễ nâng cấp lên PostgreSQL khi quy mô tăng 10× lên nhiều replica mà không đổi REST/Zod contract). |
| **Server-Sent Events (`/api/leaderboard/stream`) + Framer Motion / `canvas-confetti`** | Trình duyệt hỗ trợ `EventSource` nguyên bản qua mọi proxy HTTPS (Vercel/Render) và đáp ứng yêu cầu chuyển cảnh mượt 60fps. | SSE cô lập trong `BE/src/app.ts`; hiệu ứng cô lập trong `FE/src/components/MotionPrimitives.tsx` và tôn trọng `prefers-reduced-motion`. |

---

## 7. Rejected Alternatives

1. **Go + Protobuf/gRPC + PostgreSQL 16 (Thiết kế sơ khai ban đầu):**
   - *Lý do chuyển đổi:* Không có Go toolchain cài sẵn trên máy phát triển thực tế và tăng chi phí vận hành hạ tầng (thêm dịch vụ PostgreSQL riêng + bước codegen `buf`) trong khi quy mô cuộc thi (~35–500 cử tri) chạy hoàn hảo với `node:sqlite` WAL (`BEGIN IMMEDIATE`) trong 1 container Node.js 24 duy nhất.
2. **Ghi trực tiếp kết quả bình chọn ngược vào Google Sheet:**
   - *Lý do loại:* Nguy cơ ghi đè/hỏng bảng đăng ký gốc của lớp, bị giới hạn Google Sheets API quota và không đảm bảo tính nguyên tử chống race-condition như SQLite `UNIQUE(mssv_normalized)`.
