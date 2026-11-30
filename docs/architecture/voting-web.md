# Design: Website Bình Chọn Sản Phẩm Web AI Thực Chiến

**Date:** 2026-11-30
**Status:** proposed
**Stack:** protobuf/gRPC (`grpc-gateway`) + Docker + PostgreSQL 16; Go 1.23 / TypeScript 5.x + Next.js 15 + React 19 + Tailwind CSS + Framer Motion
**Related SRS:** [srs-voting-web.md](../product/srs-voting-web.md)

---

## 1. Problem

Cuộc thi **AI Thực Chiến** cần một nền tảng web bình chọn sản phẩm đáng tin cậy, cập nhật bảng xếp hạng thời gian thực, đồng bộ động danh sách nhóm/sinh viên từ Google Sheet CSV thực tế (có ô gộp và dữ liệu chưa đồng nhất), đồng thời bảo đảm tuyệt đối 4 rào chắn chống gian lận ở cả Frontend và Backend (khớp danh tính NFC, cấm tự bầu nhóm mình, mỗi MSSV chỉ vote 1 lần chống race-condition, rate limit + audit log minh bạch). Hệ thống cần hoàn thiện nhanh trong 1 sprint (2026-W49) với hợp đồng API mạnh về kiểu (type-safe) để Backend và Frontend triển khai song song mà không lệch schema.

---

## 2. Design

Hệ thống sử dụng kiến trúc **Modular Monolith** đóng gói bằng Docker gồm 3 container:
1. **`services/voting-api` (Go):** Dịch vụ backend hợp nhất (gRPC + `grpc-gateway` HTTP/JSON + SSE hub + Google Sheet CSV Syncer + Rate Limiter + HttpOnly Cookie Admin Auth).
2. **`apps/web` (Next.js / React / TypeScript):** Giao diện công khai (`/`, `/leaderboard`) và cổng quản trị (`/admin`) với Dark Glassmorphism + Framer Motion, gọi `voting-api` thông qua Reverse Proxy / Next.js rewrites (cùng origin để cookie `HttpOnly; SameSite=Lax` hoạt động liền mạch không cần CORS wildcard).
3. **`postgres` (PostgreSQL 16):** Lưu trữ bền vững danh sách nhóm, thành viên, cấu hình cuộc thi, phiếu bầu (khóa duy nhất `UNIQUE(mssv_normalized)`), và nhật ký kiểm toán (`audit_logs`).

### 2.1. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart TD
    Browser["Browser (Desktop / Mobile)<br/>Next.js React + Framer Motion"]
    Web["apps/web (Next.js 15)<br/>SSR + Static Assets + /api Proxy"]
    API["services/voting-api (Go 1.23)<br/>grpc-gateway REST + SSE Hub"]
    Sync["CSV Syncer Module<br/>Forward-fill + NFC Normalizer"]
    RL["Rate Limiter & Auth Middleware<br/>Token Bucket + HttpOnly Cookie"]
    Cache["In-Memory Read Cache<br/>Teams & Leaderboard (TTL 60s)"]
    SSE["SSE Broadcaster Hub<br/>/api/v1/events/leaderboard"]
    DB[("PostgreSQL 16<br/>UNIQUE(mssv_normalized)")]
    Sheet["Google Sheet CSV Export<br/>gid=0"]

    Browser -->|"HTTPS / Same-Origin"| Web
    Web -->|"Proxy /api/v1/*"| RL
    RL --> API
    RL --> SSE
    API --> Cache
    API --> DB
    API -->|"Publish Snapshot"| SSE
    SSE -->|"text/event-stream"| Browser
    API -->|"Admin Trigger / Boot"| Sync
    Sync -->|"HTTP GET CSV"| Sheet
    Sync -->|"Upsert + Preserve Overrides"| DB
```

### 2.2. Luồng bỏ phiếu chống gian lận & cập nhật Real-time

```mermaid
sequenceDiagram
    actor Voter as Sinh viên (Browser)
    participant FE as apps/web (Next.js)
    participant API as voting-api (Go)
    participant DB as PostgreSQL 16
    participant SSE as SSE Hub

    Voter->>FE: Nhập Họ tên + MSSV
    FE->>API: POST /api/v1/voters/verify (full_name, mssv)
    API->>API: Rate Limit check + NFC/trim/uppercase
    API->>DB: SELECT student + team + existing_vote BY mssv_normalized
    alt Không khớp cặp (Họ tên, MSSV)
        API->>DB: INSERT audit_logs (IDENTITY_MISMATCH)
        API-->>FE: 403 IDENTITY_MISMATCH
    else Khớp hợp lệ
        API-->>FE: 200 { voter_team_id, already_voted, voted_team_id }
        FE-->>Voter: Khóa nút vote của voter_team_id ("Nhóm của bạn")
    end

    Voter->>FE: Chọn nhóm khác & xác nhận Modal
    FE->>API: POST /api/v1/votes (full_name, mssv, target_team_id)
    Note over API: Tuyệt đối KHÔNG nhận voter_team_id từ FE
    API->>API: Rate Limit check + NFC normalize
    API->>DB: BEGIN TX
    API->>DB: SELECT settings (voting_open)
    API->>DB: SELECT student BY mssv_normalized
    alt Cổng đóng / Không khớp / Tự vote
        API->>DB: INSERT audit_logs (VOTING_CLOSED / IDENTITY_MISMATCH / SELF_VOTE_FORBIDDEN)
        API->>DB: COMMIT
        API-->>FE: 403 Error Code
    else Hợp lệ
        API->>DB: INSERT INTO votes(mssv_normalized, target_team_id) ON CONFLICT DO NOTHING
        alt RowsAffected == 0 (Race-condition / Đã vote)
            API->>DB: INSERT audit_logs (ALREADY_VOTED)
            API->>DB: COMMIT
            API-->>FE: 409 ALREADY_VOTED
        else RowsAffected == 1
            API->>DB: INSERT audit_logs (VOTE_SUCCESS, mssv_masked)
            API->>DB: COMMIT
            API->>SSE: Broadcast LeaderboardEvent (tôn trọng hide_results)
            API-->>FE: 201 VoteReceipt
            FE-->>Voter: Hiệu ứng Confetti + Vote Receipt
            SSE-->>Voter: Cập nhật Progress Bar mượt (< 1s)
        end
    end
```

### 2.3. Thiết kế thành phần (Components)

1. **`proto/voting/v1/` (Contract Package):**
   - Nguồn chân lý duy nhất định nghĩa gRPC service, REST annotations (`google.api.http`), enum mã lỗi chống gian lận, và payload `LeaderboardEvent`.
2. **`services/voting-api` (Go 1.23):**
   - `internal/normalizer`: Thuần hàm (pure functions) chuẩn hóa Unicode NFC, collapse whitespace, case-folding tiếng Việt, và hàm mask MSSV (`SE204238` → `SE20****38`).
   - `internal/sheetsync`: Tải & parse Google Sheet CSV: bỏ dòng 1–4, validate header dòng 5 cột B–G (`Khối nhóm`, `STT`, `Tên nhóm`, `Họ và tên`, `MSSV`, `Đề tài`), bỏ hoàn toàn cột A & cột I–K, forward-fill `Khối nhóm` / `Tên nhóm` / `Đề tài` (reset `Tên nhóm` và `Đề tài` khi đổi `Khối nhóm`), bỏ qua dòng trống hoàn toàn, thu thập `sync_warnings` cho dòng có tên nhưng thiếu MSSV.
   - `internal/store`: Truy vấn PostgreSQL sinh mã an toàn kiểu bằng **`sqlc`** (`pgx/v5`), thực thi transaction nguyên tử cho `CastVote` và upsert bảo toàn Admin override cho `SyncTeams`.
   - `internal/voting`: Nghiệp vụ cốt lõi (verify voter, anti-self-vote, one-vote-per-MSSV, blind-mode filtering ở tầng BE, audit logging).
   - `internal/auth`: Xác thực Admin (so sánh bcrypt/argon2 hash + ký phiên HMAC-SHA256 hoặc lưu bảng `admin_sessions`), phát cookie `HttpOnly; SameSite=Lax; Path=/` (`Secure` bật qua env), bảo vệ CSRF bằng kiểm tra `Origin` trên mọi request đổi trạng thái.
   - `internal/ratelimit`: Token-bucket / sliding-window theo IP + session cookie key (có cleanup goroutine chống rò rỉ bộ nhớ, hỗ trợ cấu hình `TRUSTED_PROXY_CIDRS` để đọc `X-Forwarded-For` an toàn).
   - `internal/realtime`: In-memory pub/sub hub phát sự kiện SSE `LeaderboardEvent` tới các client đang kết nối (heartbeat 20s giữ kết nối xuyên proxy).
3. **`apps/web` (Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS):**
   - `src/lib/api`: Generated OpenAPI TypeScript client + Zod schemas xác thực dữ liệu biên mạng (không có `as SomeType`).
   - `src/components/motion`: Thư viện component hiệu ứng tái sử dụng (PageTransition, StaggerGrid, SpotlightTiltCard, ConfirmVoteModal + Confetti, AnimatedRankBar), toàn bộ tuân thủ `useReducedMotion()`.
   - `src/app/page.tsx`: Showcase danh sách nhóm, thanh xác thực cử tri, tìm kiếm/lọc, nút xem demo & bình chọn.
   - `src/app/leaderboard/page.tsx`: Bảng xếp hạng Real-time (SSE), chế độ Blind Mode kịch tính + hiệu ứng Reveal, và bảng Audit Log công khai (MSSV đã che).
   - `src/app/admin/page.tsx` & `src/app/admin/login/page.tsx`: Dashboard quản trị (đóng/mở cổng, ẩn/hiện kết quả, nút Sync Google Sheet + cảnh báo anomaly, chỉnh sửa Link Demo/Đề tài/Mô tả, thống kê & xuất CSV Audit Log).

### 2.4. Mô hình dữ liệu PostgreSQL (`migrations/001_init.sql`)

```sql
CREATE TABLE app_settings (
    id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    voting_open         BOOLEAN NOT NULL DEFAULT FALSE,
    hide_results        BOOLEAN NOT NULL DEFAULT FALSE,
    last_synced_at      TIMESTAMPTZ,
    last_sync_summary   JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE teams (
    id                  TEXT PRIMARY KEY,              -- slug ổn định từ Khối nhóm, vd: 'nhom-1'
    block_name          TEXT NOT NULL UNIQUE,          -- 'Nhóm 1'
    sort_order          INT  NOT NULL,                 -- 1..N
    team_name           TEXT NOT NULL,                 -- 'Anti-Antigravity'
    topic               TEXT NOT NULL DEFAULT '',
    topic_overridden    BOOLEAN NOT NULL DEFAULT FALSE,
    description         TEXT NOT NULL DEFAULT '',
    demo_url            TEXT NOT NULL DEFAULT '',
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE members (
    id                   BIGSERIAL PRIMARY KEY,
    team_id              TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    slot_label           TEXT NOT NULL,                -- '1', '2', ..., '5 (Tùy chọn)'
    full_name            TEXT NOT NULL,                -- NFC trimmed
    full_name_normalized TEXT NOT NULL,                -- NFC trimmed collapsed lowercased
    mssv                 TEXT,                         -- NULL nếu thiếu trên Sheet
    mssv_normalized      TEXT UNIQUE,                  -- UPPER(TRIM(NFC)), partial unique cho non-null
    is_eligible_voter    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE votes (
    id                   BIGSERIAL PRIMARY KEY,
    mssv_normalized      TEXT NOT NULL UNIQUE REFERENCES members(mssv_normalized),
    voter_team_id        TEXT NOT NULL REFERENCES teams(id),
    target_team_id       TEXT NOT NULL REFERENCES teams(id),
    CHECK (voter_team_id <> target_team_id),           -- Lớp bảo vệ chống tự vote ở ngay DB!
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
    id                   BIGSERIAL PRIMARY KEY,
    event_type           TEXT NOT NULL,                -- 'VOTE_CAST', 'VERIFY_ATTEMPT', 'ADMIN_SYNC', 'SETTINGS_CHANGE'
    outcome              TEXT NOT NULL,                -- 'SUCCESS', 'REJECTED'
    error_code           TEXT NOT NULL DEFAULT '',     -- 'IDENTITY_MISMATCH', 'SELF_VOTE_FORBIDDEN', 'ALREADY_VOTED', 'VOTING_CLOSED', 'RATE_LIMITED'
    mssv_masked          TEXT NOT NULL DEFAULT '',     -- 'SE20****38' (công khai)
    mssv_normalized      TEXT NOT NULL DEFAULT '',     -- chỉ Admin xem được
    target_team_id       TEXT REFERENCES teams(id),
    ip_hash              TEXT NOT NULL DEFAULT '',     -- SHA-256(IP + daily salt)
    user_agent           TEXT NOT NULL DEFAULT '',
    metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_votes_target_team ON votes(target_team_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_public ON audit_logs(event_type, outcome, created_at DESC);
```

> **Defense-in-Depth ở tầng CSDL:** Bảng `votes` ép đồng thời 2 ràng buộc cứng: `UNIQUE(mssv_normalized)` (chống tuyệt đối vote lần 2 và race-condition) và `CHECK (voter_team_id <> target_team_id)` (chống tuyệt đối tự vote ngay cả khi có lỗi logic ở tầng ứng dụng).

### 2.5. Deployment Shape & Cấu hình

- **Containerization:**
  - `services/voting-api/Dockerfile`: Multi-stage (`golang:1.23-alpine` build static binary → `gcr.io/distroless/static-debian12:nonroot`).
  - `apps/web/Dockerfile`: Multi-stage (`node:22-alpine` build Next.js `output: "standalone"` → minimal non-root runner).
  - `docker-compose.yml`: Chạy `postgres:16-alpine` (kèm healthcheck), `voting-api` (tự chạy SQL migrations khi boot + initial sheet sync nếu DB rỗng), và `web` (proxy `/api/*` → `http://voting-api:8080`).
- **Secrets & Env Vars (không bao giờ bake vào image):**
  - `DATABASE_URL`
  - `GOOGLE_SHEET_CSV_URL`
  - `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` (bcrypt)
  - `SESSION_SIGNING_KEY` (32+ bytes ngẫu nhiên), `COOKIE_SECURE` (`true` prod / `false` local)
  - `IP_HASH_SALT`, `ALLOWED_ORIGIN`
- **Ghi chú mở rộng quy mô 10× (từ ~50 lên ~500–5.000 cử tri đồng thời):**
  - Kiến trúc hiện tại xử lý thoải mái tới vài nghìn cử tri trên 1 node Go + PostgreSQL. Nếu mở rộng lên nhiều replica API phía sau Load Balancer: chuyển In-Memory Cache & Rate Limiter sang Redis và chuyển SSE Hub sang PostgreSQL `LISTEN/NOTIFY` hoặc Redis Pub/Sub — không cần thay đổi bất kỳ `.proto` contract hay DB constraint nào.

---

## 3. Language Choices

| Component | Language | Why this one | Type gate in CI |
|---|---|---|---|
| `services/voting-api` | **Go 1.23** | Mặc định cho dịch vụ backend có xử lý đồng thời (goroutines cho SSE hub, rate limiter, atomic voting transactions), binary nhỏ gọn, `grpc-gateway` & `sqlc` hỗ trợ hạng nhất. | `go vet ./...` + `go test -race ./...` + `go build ./...` |
| `apps/web` | **TypeScript 5.x** (Next.js 15 / React 19) | Ngôn ngữ bắt buộc cho trình duyệt; chia sẻ kiểu sinh tự động từ OpenAPI/proto và kiểm tra biên mạng bằng `zod`. | `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) + `vitest run` |

*(Hệ thống chỉ dùng đúng **2 ngôn ngữ được phê duyệt** — Go và TypeScript — không cần Python vì không có workload ML/ETL phức tạp.)*

---

## 4. Contracts

Mọi ranh giới (boundary) trong hệ thống đều có schema định danh, quản lý phiên bản và sinh mã tự động (không chỉnh sửa file generated bằng tay):

| Boundary | Schema / Source of Truth | Format | Generated Artifacts | Runtime Validation |
|---|---|---|---|---|
| **FE ↔ BE REST/gRPC API** | `proto/voting/v1/voting.proto` | Protobuf v3 + `google.api.http` (`buf.yaml`, `buf.gen.yaml`) | Go: `gen/go/voting/v1/*.pb.go`, `*_grpc.pb.go`, `*.pb.gw.go`<br/>OpenAPI: `gen/openapi/voting.swagger.json`<br/>TS: `apps/web/src/lib/api/schema.gen.ts` | Go: proto unmarshaler + explicit domain validators<br/>TS: `zod` schemas đối chiếu với generated types |
| **BE → FE Realtime SSE** | `LeaderboardEvent` trong `proto/voting/v1/voting.proto` | JSON serialized bằng `protojson` trên `text/event-stream` | Go: `votingv1.LeaderboardEvent`<br/>TS: `LeaderboardEvent` type | FE parse mọi SSE frame bằng `LeaderboardEventSchema.safeParse()` |
| **BE ↔ PostgreSQL** | `services/voting-api/migrations/*.sql` + `queries/*.sql` | SQL DDL + `sqlc.yaml` | Go: `internal/store/sqlc/*.sql.go` | Kiểm tra tại compile-time bởi `sqlc` + `go build` |
| **BE ↔ Google Sheet CSV** | Cấu trúc header `B5:G5` trong `internal/sheetsync` | RFC 4180 CSV | Typed Go struct `ParsedSheetResult` | Kiểm tra khớp tên 6 cột header; báo lỗi rõ nếu Sheet đổi cấu trúc |

### Danh sách Endpoint chính (`voting.proto` → `grpc-gateway`)

- **Public:**
  - `GET  /api/v1/status` — trạng thái cổng (`voting_open`, `hide_results`, `total_votes`, `total_eligible_voters`, `last_synced_at`)
  - `GET  /api/v1/teams` — danh sách nhóm + thành viên (có cache TTL 60s)
  - `POST /api/v1/voters/verify` — xác thực `(full_name, mssv)` → trả `voter_team_id`, `already_voted`, `voted_team_id`
  - `POST /api/v1/votes` — bỏ phiếu nguyên tử (chống tự vote + chống trùng + chống race-condition)
  - `GET  /api/v1/leaderboard` — bảng xếp hạng (tôn trọng `hide_results` ở tầng BE)
  - `GET  /api/v1/audit-logs/public` — nhật ký công khai (chỉ `VOTE_CAST` thành công, MSSV đã che; ẩn nhóm đích khi bật `hide_results`)
  - `GET  /api/v1/events/leaderboard` — luồng SSE cập nhật thời gian thực
- **Admin (yêu cầu Cookie `HttpOnly` hợp lệ):**
  - `POST /api/v1/admin/login` — set cookie `voting_admin_session`
  - `POST /api/v1/admin/logout` — xóa cookie & thu hồi phiên
  - `GET  /api/v1/admin/me` — kiểm tra phiên Admin hiện tại
  - `PATCH /api/v1/admin/settings` — bật/tắt `voting_open`, `hide_results`
  - `POST /api/v1/admin/sync` — tải lại Google Sheet CSV, upsert DB, trả `sync_warnings`
  - `PATCH /api/v1/admin/teams/{team_id}` — cập nhật `demo_url`, `topic`, `description`
  - `GET  /api/v1/admin/leaderboard` — luôn trả số phiếu thật (kể cả khi đang bật `hide_results`)
  - `GET  /api/v1/admin/audit-logs` & `GET /api/v1/admin/audit-logs/export.csv` — xem & xuất đầy đủ audit log

---

## 5. Test Strategy

Mọi thành phần đều thiết kế theo nguyên tắc **Test-Driven Design** (pure logic ở lõi, I/O đẩy ra biên qua interface để tiêm phụ thuộc):

### 5.1. `services/voting-api` (Go)
- **Unit Tests (table-driven, chạy trong CI không cần DB):**
  - `TestNormalizeVietnameseName`: NFC vs NFD (ví dụ `"Huỳnh Khắc Kiệt"` dựng sẵn vs tổ hợp dấu), nhiều khoảng trắng, chữ hoa/thường tiếng Việt (`Đ`/`đ`, `Ý`/`ý`).
  - `TestNormalizeAndMaskMSSV`: trim khoảng trắng (`"SS204050 "` → `"SS204050"`), lowercase (`"se204238"` → `"SE204238"`), masking (`"SE204238"` → `"SE20****38"`).
  - `TestSheetCSVParser_RealFixture`: sử dụng snapshot CSV thực tế của cuộc thi → assert chính xác 7 nhóm, 34 thành viên, 33 cử tri hợp lệ, bỏ cột A & I–K, forward-fill đúng Nhóm 3–6, bỏ qua dòng trống 30, phát hiện cảnh báo dòng 15 (`Ngô Thị Kim Ngân` thiếu MSSV).
  - `TestRateLimiter_TokenBucket`: burst, chặn `429`, phục hồi sau cửa sổ thời gian.
  - `TestAdminURLValidation`: chấp nhận `https://...`, `http://...`, chặn `javascript:alert(1)`, `data:...`.
- **Integration & Concurrency Tests (PostgreSQL thật trong Docker container, chạy với `go test -race`):**
  - `TestSyncPreservesAdminOverrides`: chỉnh `demo_url` và `topic`, chạy sync lại → assert không mất override.
  - `TestAntiCheating_AllRules`:
    1. Sai tên hoặc sai MSSV → `403 IDENTITY_MISMATCH` + ghi `audit_logs`.
    2. Tự vote nhóm mình (kể cả cố tình gửi kèm field lạ trong payload) → `403 SELF_VOTE_FORBIDDEN`.
    3. Cổng đóng → `403 VOTING_CLOSED`.
    4. **Race-Condition Test:** phóng **20 goroutine đồng thời** qua barrier gọi `CastVote` cho cùng 1 MSSV → assert đúng **1** thành công, **19** nhận `409 ALREADY_VOTED`, `SELECT COUNT(*) FROM votes == 1`.
  - `TestBlindMode_ServerEnforced`: bật `hide_results = true` → `GET /api/v1/leaderboard` và SSE payload không chứa số phiếu chi tiết từng nhóm, trong khi `GET /api/v1/admin/leaderboard` vẫn trả đầy đủ.
  - `TestAdminCookieAuth`: không có cookie → `401`; login thành công trả header `Set-Cookie` chứa `HttpOnly` và `SameSite=Lax`; sau logout cookie cũ không còn hợp lệ.
- **Contract Tests:**
  - Kiểm chứng `buf generate` không phát sinh diff bẩn trong git (`git diff --exit-code gen/ apps/web/src/lib/api/schema.gen.ts`).
  - Kiểm chứng mọi JSON response từ `grpc-gateway` pass qua `zod` schema của Frontend trên fixture thật.

### 5.2. `apps/web` (TypeScript / Next.js)
- **Unit & Component Tests (`Vitest` + `@testing-library/react`):**
  - `VoterVerifyBar.test.tsx`: kiểm tra hiển thị lỗi từng mã `IDENTITY_MISMATCH`, `ALREADY_VOTED`, `RATE_LIMITED`.
  - `TeamCard.test.tsx`: khi `team.id === voter.teamId`, nút Bình chọn bị `disabled` và hiển thị nhãn `"Nhóm của bạn"`.
  - `LeaderboardView.test.tsx`: hiển thị đúng chế độ Blind Mode vs Reveal Mode và parse an toàn SSE event qua `zod`.
  - `AdminDashboard.test.tsx`: kiểm tra toggle cổng bình chọn, hiển thị `sync_warnings`, validate form `demo_url`.
- **End-to-End Tests (`Playwright` chạy trên `docker compose`):**
  - Happy path + Anti-cheating flow: Admin login → Sync Sheet → gắn Demo URL cho Nhóm 1 → mở cổng → Sinh viên Nhóm 1 xác thực → thấy Nhóm 1 bị khóa → bầu cho Nhóm 2 → xác nhận modal + thấy thông báo thành công → kiểm tra Leaderboard cập nhật real-time không cần reload → thử vote lần 2 bị từ chối → Admin bật Blind Mode xác nhận network response không lộ tỷ số.

---

## 6. Delivery Slices

Các lát cắt (vertical & contract-first) được thiết kế để tránh chuỗi tuần tự dài và cho phép song song hóa tối đa sau lát cắt hợp đồng `S1`:

1. **`S1` [Contract-First]:** Định nghĩa `proto/voting/v1/voting.proto`, pipeline `buf` sinh code Go (`gRPC` + `grpc-gateway`), OpenAPI & TypeScript client + Zod schemas + stub server.
   - *Acceptance criterion:* `buf lint`, `buf generate`, `go build`, `tsc --noEmit` xanh trên CI với server stub trả dữ liệu mẫu hợp lệ.
2. **`S2` [BE — Sync & Storage]:** Migrations PostgreSQL (`sqlc`), parser Google Sheet CSV (forward-fill + NFC + `sync_warnings`), cache đọc 60s, và bảo toàn Admin override.
   - *Acceptance criterion:* Unit test trên CSV thực tế (7 nhóm / 34 TV / 33 cử tri / 1 warning) + integration test PostgreSQL pass xanh.
3. **`S3` [BE — Anti-Cheating & Atomic Voting]:** Logic xác thực NFC `(Họ tên, MSSV)`, cấm tự vote từ DB + DB `CHECK`, `UNIQUE(mssv_normalized)` chống race-condition, rate limit theo IP/phiên, và `audit_logs` (masked public / full admin).
   - *Acceptance criterion:* Integration test 20 goroutines đồng thời (`go test -race`) đạt đúng 1 thành công / 19 `409 ALREADY_VOTED` và chặn 100% self-vote/mismatch.
4. **`S4` [FE — Showcase & Motion UI]:** Khung Next.js + Tailwind Dark Glassmorphism + Framer Motion (page transitions, staggered reveal, spotlight/tilt card, `prefers-reduced-motion`), hiển thị danh sách nhóm, tìm kiếm, link demo.
   - *Acceptance criterion:* Render sạch 7 nhóm từ generated client/mock trên Desktop & Mobile `375px`, `tsc --noEmit` & Vitest xanh.
5. **`S5` [FE — Voting Flow & Anti-Cheating UX]:** Luồng xác thực cử tri, tự động khóa thẻ nhóm mình (`"Nhóm của bạn"`), Modal xác nhận + Confetti khi thành công, xử lý rõ mọi mã lỗi `403`/`409`/`429`.
   - *Acceptance criterion:* Component tests kiểm chứng khóa tự vote & luồng xác nhận; chạy ghép trơn tru với `S3`.
6. **`S6` [BE + FE — Realtime Leaderboard & Blind Mode]:** SSE broadcaster hub + `GET /api/v1/leaderboard` (ẩn số phiếu ở BE khi `hide_results=true`) + UI bảng xếp hạng thanh progress mượt (`layout` spring), Reveal animation và Public Audit Log đã che MSSV.
   - *Acceptance criterion:* Vote mới cập nhật trình duyệt khác < 1s; khi bật Blind Mode network JSON không chứa số phiếu từng nhóm.
7. **`S7` [BE + FE — Admin Portal `/admin`]:** Đăng nhập cookie `HttpOnly` + CSRF Origin check; giao diện mở/đóng cổng, ẩn/hiện kết quả, nút Sync Google Sheet + danh sách `sync_warnings`, chỉnh sửa `demo_url`/`topic`/`description`, thống kê & xuất CSV Audit Log.
   - *Acceptance criterion:* Không có cookie trả `401`; Admin thao tác trọn luồng Sync → gắn link → mở cổng → xuất CSV thành công.
8. **`S8` [Phase 2 — Docker Compose, CI & E2E Hardening]:** Multi-stage Dockerfiles, `docker-compose.yml`, GitHub Actions CI gate đầy đủ, và bộ E2E Playwright kiểm chứng toàn trình.
   - *Acceptance criterion:* `docker compose up --build` khỏe mạnh và toàn bộ kịch bản E2E anti-cheating + realtime pass xanh.

### Chuỗi phụ thuộc còn lại (Critical Path)

```
S1 (Contract) ──▶ S3 (Anti-Cheating BE) ──▶ S5 (Voting UX FE)
              ├──▶ S2 (Sheet Sync & DB BE) ──▶ S7 (Admin Portal)
              ├──▶ S4 (Showcase UI FE) ──────▶ S5
              └──▶ S6 (Realtime Leaderboard, chạy song song sau S1/S3)
                                                └──▶ S8 (Docker + E2E)
```

- **Độ dài chuỗi dài nhất trong Phase 1:** **3 mắt xích** (`S1 → S3 → S5`, và `S1 → S2 → S7`).
- **Lý do mỗi cạnh là phụ thuộc thật:**
  - `S1 → {S2, S3, S4, S6}`: Các thành phần cần mã Go/TypeScript sinh ra từ `.proto` để biên dịch và viết contract test.
  - `S2 → S3`: `CastVote` đọc bảng `members` và `teams` do migration của `S2` tạo ra (có thể rút ngắn nếu migration nằm chung ở `S2` và hoàn tất ngày đầu).
  - `S3 → S5`: `S5` có thể dựng UI dựa trên stub của `S1`, nhưng hoàn tất tích hợp kiểm thử chống gian lận end-to-end với mã lỗi thật từ `S3`.

---

## 7. Deviations from the Default Stack

| Deviation | Lý do kỹ thuật | Ranh giới cô lập (Containment Boundary) |
|---|---|---|
| **Server-Sent Events (`text/event-stream`) song song với `grpc-gateway`** | Trình duyệt hỗ trợ `EventSource` nguyên bản với tự động reconnect xuyên qua mọi HTTP/1.1 & HTTP/2 reverse proxy mà không cần triển khai gRPC-Web proxy (Envoy) cồng kềnh cho quy mô 1 sự kiện. | Cô lập hoàn toàn trong 1 handler HTTP duy nhất (`GET /api/v1/events/leaderboard`); payload JSON vẫn được sinh từ message `LeaderboardEvent` trong `.proto` (`protojson`) và kiểm tra bằng `zod` ở Frontend. |
| **Framer Motion + `canvas-confetti` trên `apps/web`** | Yêu cầu bắt buộc của sản phẩm về hiệu ứng chuyển cảnh mượt (page transitions, staggered card reveal, spotlight/tilt, confetti khi vote, animated leaderboard bars). | Cô lập trong thư mục `apps/web/src/components/motion/`; mọi hiệu ứng đọc `useReducedMotion()` để đảm bảo khả năng tiếp cận (accessibility). |

---

## 8. Rejected Alternatives

1. **Full-stack Next.js Route Handlers + SQLite (1 ngôn ngữ TypeScript):**
   - *Lý do loại:* Lệch khỏi stack chuẩn `Go + Protobuf/gRPC + grpc-gateway` của bộ quy chuẩn kiến trúc; SQLite dễ gặp `SQLITE_BUSY` khi ghi đồng thời kết hợp đọc SSE/audit log trong sự kiện đông người; không có ranh giới contract `.proto` rõ ràng tách biệt dịch vụ lõi và giao diện.
2. **Firebase Realtime Database / Supabase trực tiếp từ trình duyệt:**
   - *Lý do loại:* Phụ thuộc dịch vụ bên thứ ba và đặt logic chống gian lận vào Security Rules khó kiểm thử unit/concurrency tự động trong CI, khó kiểm soát cookie `HttpOnly` tùy biến và khó đóng gói chạy offline/on-premise bằng `docker compose` nếu mạng hội trường không ổn định.
