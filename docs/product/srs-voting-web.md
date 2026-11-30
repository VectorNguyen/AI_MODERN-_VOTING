# SRS / PRD: Website Bình Chọn Sản Phẩm Web AI Thực Chiến

**Date:** 2026-11-30
**Status:** draft
**Owner:** VectorNguyen
**Repository:** `https://github.com/VectorNguyen/AI_MODERN-_VOTING`
**Project Board:** `https://github.com/users/VectorNguyen/projects/5`
**Source Data (Google Sheet CSV):** `https://docs.google.com/spreadsheets/d/10jBJAt68jSR1cXLyDQuTV93GTu0tZ_9CfXqbzLTCAVg/export?format=csv&gid=0`

---

## 1. Problem

Trong cuộc thi **AI Thực Chiến**, các nhóm sinh viên trình diễn sản phẩm web và cần một cơ chế bình chọn công bằng, trực quan và minh bạch ngay tại sự kiện. Nếu dùng biểu mẫu thủ công (Google Forms) hoặc công cụ poll thông thường, ban tổ chức và sinh viên gặp 4 vấn đề nghiêm trọng:

1. **Rủi ro gian lận cao:** Người tham gia có thể vote nhiều lần bằng nhiều trình duyệt/email phụ, nhập tên giả không nằm trong danh sách lớp, hoặc tự bầu cho chính nhóm mình.
2. **Dữ liệu đăng ký thực tế thiếu đồng nhất:** Bảng Google Sheet đăng ký của lớp có ô gộp (merged cells), khoảng trắng thừa ở họ tên/MSSV, bảng thống kê phụ ở bên phải, và danh sách có thể được cập nhật sát giờ thi — nhập tay vào web rất dễ sai lệch.
3. **Thiếu kiểm soát công bố kết quả:** Không thể vừa thu nhận phiếu thời gian thực vừa giữ kịch tính (ẩn tỷ số đến khi đóng cổng) hoặc khóa cổng bình chọn ngay lập tức khi hết giờ.
4. **Trải nghiệm trình diễn rời rạc:** Sinh viên không có nơi tập trung để xem đề tài, danh sách thành viên, mở nhanh link web demo của từng nhóm và theo dõi bảng xếp hạng trực tiếp.

---

## 2. Target Users

| Vai trò | Công việc cần hoàn thành (Job-to-be-Done) |
|---|---|
| **Sinh viên dự thi (Cử tri)** | Xem nhanh danh sách các nhóm và trải nghiệm link web demo; xác thực bằng Họ và tên + MSSV và bỏ đúng 1 phiếu hợp lệ cho nhóm mình yêu thích (khác nhóm mình) mà không gặp lỗi vặt về gõ tiếng Việt hay khoảng trắng. |
| **Ban tổ chức / Admin (`/admin`)** | Đồng bộ danh sách nhóm mới nhất từ Google Sheet chỉ với 1 nút bấm; cập nhật link web demo & mô tả đề tài cho từng nhóm; mở/đóng cổng bình chọn, bật/tắt chế độ ẩn kết quả, và kiểm tra audit log minh bạch khi có khiếu nại. |
| **Khán giả / Giảng viên** | Theo dõi bảng xếp hạng trực quan theo thời gian thực trên màn hình chiếu hội trường hoặc điện thoại, đồng thời kiểm chứng tính minh bạch qua nhật ký phiếu bầu đã ẩn bớt danh tính. |

---

## 3. Phân tích dữ liệu nguồn thực tế (Google Sheet CSV)

Dữ liệu thực tế được tải và phân tích ngày **2026-11-30** từ CSV export (`gid=0`, tổng cộng **40 dòng**, 2.430 bytes).

### 3.1. Cấu trúc CSV thực tế & Quy tắc Parse bắt buộc

- **Dòng 1–4:** Tiêu đề bảng (`BẢNG ĐĂNG KÝ NHÓM AI THỰC CHIẾN`), dòng hướng dẫn và các dòng trống → **Bỏ qua**.
- **Dòng 5 (Header chuẩn):** Bỏ cột `A` (trống), đọc chính xác 6 cột `B–G`:
  `Khối nhóm` | `STT` | `Tên nhóm` | `Họ và tên` | `MSSV` | `Đề tài`
- **Cột `H–K`:** Chứa cột đệm và bảng `TỔNG QUAN ĐĂNG KÝ` (lưu ý: bảng phụ này có số liệu lệch/cũ như 54 thành viên, Nhóm 10) → **Tuyệt đối bỏ qua khi parse**.
- **Quy tắc Forward-Fill:**
  - `Khối nhóm` (cột B): Chỉ điền ở dòng `STT = 1` của mỗi khối (`Nhóm 1` … `Nhóm 7`), trống ở các dòng `STT = 2..5` → forward-fill theo dòng trước đó.
  - Khi `Khối nhóm` đổi sang khối mới → **reset** giá trị forward-fill của `Tên nhóm` và `Đề tài` để không bao giờ kế thừa nhầm từ nhóm trước.
  - `Tên nhóm` (cột D) và `Đề tài` (cột G): Forward-fill trong cùng `Khối nhóm` (thực tế Nhóm 3, 4, 5, 6 chỉ điền `Tên nhóm` ở dòng STT 1).

### 3.2. Kết quả kiểm kê dữ liệu thực tế

| Khối nhóm | Tên nhóm | Tổng TV đăng ký | Cử tri hợp lệ (có MSSV) | Đề tài trên Sheet | Ghi chú dữ liệu thực tế |
|---|---|---:|---:|---|---|
| Nhóm 1 | `Anti-Antigravity` | 5 | 5 | *(trống)* | Đủ 5 TV (`CE200178`, `SE204238`, `SE201562`, `SE200026`, `SE220063`) |
| Nhóm 2 | `VETERAN` | 5 | 4 | *(trống)* | Dòng 15: `Ngô Thị Kim Ngân ` có khoảng trắng cuối & **thiếu MSSV** |
| Nhóm 3 | `TopDev` | 5 | 5 | *(trống)* | Chỉ điền Tên nhóm ở STT 1; dòng 20: `SS204050 ` có khoảng trắng cuối |
| Nhóm 4 | `NuGit` | 5 | 5 | *(trống)* | Chỉ điền Tên nhóm ở STT 1 |
| Nhóm 5 | `FreeFive` | 4 | 4 | *(trống)* | Chỉ điền Tên nhóm ở STT 1; dòng 30 (STT 5 tùy chọn) trống hoàn toàn |
| Nhóm 6 | `J7` | 5 | 5 | *(trống)* | Chỉ điền Tên nhóm ở STT 1 |
| Nhóm 7 | `xelancobandap` | 5 | 5 | *(trống)* | Đủ 5 TV |
| **Tổng cộng** | **7 nhóm** | **34** | **33** | **0/7 đã điền** | **0 MSSV trùng lặp**; tiền tố gồm `SE` (31), `CE` (1), `SS` (1) |

### 3.3. Yêu cầu xử lý các bất thường (Data Anomalies) phát hiện được

1. **Khoảng trắng thừa:** Tự động `trim()` và gộp nhiều khoảng trắng liên tiếp thành 1 dấu cách cho cả `Họ và tên`, `MSSV`, `Tên nhóm`, `Đề tài`.
2. **Dòng tùy chọn trống (ví dụ dòng 30 – Nhóm 5 STT 5):** Bỏ qua sạch, không tạo bản ghi thành viên rỗng.
3. **Thành viên có tên nhưng thiếu MSSV (ví dụ dòng 15 – `Ngô Thị Kim Ngân`):**
   - Vẫn hiển thị trong danh sách thành viên công khai của nhóm để đảm bảo ghi nhận công sức thành viên.
   - **Không** đưa vào chỉ mục cử tri hợp lệ (tuyệt đối không tạo khóa MSSV rỗng `""`).
   - Ghi nhận vào danh sách **Cảnh báo đồng bộ (Sync Warnings)** trên trang `/admin` để BTC nhắc sinh viên bổ sung trên Sheet và bấm Sync lại.
4. **Cột `Đề tài` đang trống ở cả 7 nhóm & chưa có cột `Link Web Demo`:** Hệ thống phải hỗ trợ Admin nhập/chỉnh sửa `demo_url`, `topic`, `description` cho từng nhóm và **bảo toàn phần chỉnh sửa của Admin** khi đồng bộ lại từ Google Sheet.
5. **Đa dạng tiền tố MSSV (`SE`, `CE`, `SS`, …):** Không hardcode regex chỉ nhận `SE`; chuẩn hóa bằng Unicode NFC + `trim()` + `toUpperCase()` và đối chiếu chính xác với bảng đăng ký.

---

## 4. Success Metrics

| Metric | Baseline | Target | Cách đo |
|---|---|---|---|
| Tỷ lệ ngăn chặn gian lận (sai danh tính, tự vote, vote trùng, race-condition) | 0% (chưa có hệ thống) | **100%** (0 phiếu bất hợp lệ lọt vào DB) | Integration & concurrency tests + kiểm tra Audit Log sự kiện |
| Tỷ lệ cử tri hợp lệ hoàn tất bỏ phiếu thành công ở lần thử đầu | Chưa đo (instrument first) | **≥ 95%** | `votes_succeeded / (votes_succeeded + identity_mismatch_for_valid_mssv)` |
| Thời gian phản hồi API bỏ phiếu (P95) | N/A | **< 300 ms** | Backend request metrics dưới tải 50 req/s đồng thời |
| Độ trễ cập nhật bảng xếp hạng Real-time | N/A (reload thủ công) | **< 1 giây** từ khi vote thành công | E2E test đo độ trễ sự kiện SSE đến client |
| Thời gian Admin đồng bộ lại Google Sheet | ~10 phút nhập tay | **< 3 giây** qua 1 click | Đo trực tiếp trên `/admin` với Sheet thật |

---

## 5. Yêu cầu chức năng chi tiết (Functional Requirements)

### FR-01: Đồng bộ dữ liệu nguồn động từ Google Sheet CSV & Quản lý Metadata nhóm
- Hệ thống tải CSV từ URL cấu hình qua biến môi trường (`GOOGLE_SHEET_CSV_URL`).
- Thực hiện parse theo đúng quy tắc Mục 3.1 & 3.3 (bỏ cột A, header dòng 5, chỉ lấy cột B–G, forward-fill theo khối nhóm, chuẩn hóa Unicode NFC, tạo báo cáo `sync_warnings`).
- **Cơ chế Cache & Fallback:** Lưu kết quả đã chuẩn hóa vào CSDL quan hệ (persistent store) kèm `last_synced_at` và TTL cache đọc cho public API (mặc định 60 giây, invalidate ngay khi Admin sync hoặc có vote mới). Nếu Google Sheet tạm lỗi khi sync, giữ nguyên dữ liệu hợp lệ gần nhất và báo lỗi rõ cho Admin.
- **Bảo toàn chỉnh sửa của Admin (Override Merge Policy):**
  - `demo_url`, `description`, `thumbnail_url` do Admin quản lý hoàn toàn, không bị xóa khi sync Sheet.
  - `topic` (Đề tài): nếu Admin đã chỉnh tay (`topic_overridden = true`), sync Sheet không ghi đè; nếu chưa override thì cập nhật theo Sheet.
  - Khóa định danh ổn định của nhóm là `block_key` chuẩn hóa (ví dụ `nhom-1` từ `Nhóm 1`) để việc đổi tên nhóm trên Sheet không làm mất phiếu bầu hay link demo đã gắn.

### FR-02: Xác thực & Chống gian lận (Anti-Cheating) bắt buộc ở cả FE & BE

| Lớp bảo vệ | Quy tắc bắt buộc | Xử lý Frontend (UX) | Xử lý Backend (Source of Truth) | Mã lỗi / HTTP |
|---|---|---|---|---|
| **1. Khớp danh tính `(Họ và tên, MSSV)`** | Chuẩn hóa Unicode **NFC**, trim đầu/cuối, gộp nhiều khoảng trắng liên tiếp thành 1, không phân biệt hoa/thường cho `MSSV` và `Họ và tên`. | Form nhập Họ và tên + MSSV (bước xác thực trước hoặc trong modal vote); trim/chuẩn hóa hiển thị; thông báo lỗi thân thiện khi không khớp. | Chuẩn hóa lại toàn bộ input trên server; tra cứu theo `mssv_normalized`, so sánh `full_name_normalized` khớp chính xác với bản ghi đăng ký hợp lệ. Không trả lộ thông tin đúng của MSSV khác. | `403` `IDENTITY_MISMATCH` |
| **2. Cấm tự bình chọn nhóm mình** | Sinh viên không được vote cho nhóm chứa MSSV của mình. | Sau khi xác thực danh tính, API `/voters/verify` trả về `voter_team_id` của sinh viên; UI tự động **khóa/vô hiệu hóa** nút bình chọn của chính nhóm đó và gắn nhãn `"Nhóm của bạn"`. | **Tuyệt đối không tin `voter_team_id` từ FE.** BE tự tra cứu `team_id` của cử tri từ DB theo `mssv_normalized`; nếu `voter.team_id == target_team_id` → từ chối ngay. | `403` `SELF_VOTE_FORBIDDEN` |
| **3. Mỗi MSSV chỉ vote đúng 1 lần + Chống Race Condition** | Không cho phép vote lần 2, kể cả khi gửi 10+ request đồng thời trong cùng mili-giây. | Nếu cử tri đã vote, hiển thị badge `"Bạn đã bình chọn cho nhóm X"` và khóa toàn bộ nút bình chọn. | Ràng buộc `UNIQUE(mssv_normalized)` ở tầng DB + transaction nguyên tử (`INSERT ... ON CONFLICT (mssv_normalized) DO NOTHING` kết hợp lock theo khóa cử tri). Không cho phép ghi đè hay hủy phiếu từ phía cử tri. | `409` `ALREADY_VOTED` |
| **4. Chống spam & Cổng đóng** | Chặn spam brute-force dò danh sách tên/MSSV và chặn vote khi cổng đóng. | Hiển thị banner trạng thái cổng (Đang mở / Đã đóng) và đếm ngược/thông báo khi bị giới hạn tốc độ. | Rate limit theo IP + session cookie/header trên `/voters/verify` (ví dụ 10 req/phút/IP) và `/votes` (ví dụ 5 req/phút/IP); kiểm tra `voting_open == true` trong cùng transaction ghi phiếu. | `429` `RATE_LIMITED` / `403` `VOTING_CLOSED` |
| **5. Audit Log minh bạch** | Ghi nhận đầy đủ mọi lượt bầu hợp lệ và các lượt bị từ chối. | Tab/bảng nhật ký công khai chỉ hiển thị thời gian, **MSSV đã che** (ví dụ `SE20****38`), và tên nhóm được bầu (ẩn khi đang bật Blind Mode). | Lưu `audit_logs` bất biến (append-only): `timestamp`, `action`, `mssv_masked`, `mssv_raw` (chỉ Admin thấy), `target_team_id`, `outcome`, `error_code`, `ip_hash`, `user_agent`. | — |

### FR-03: Giao diện Danh sách nhóm & Bình chọn công khai (`/`)
- Hiển thị tổng quan sự kiện: trạng thái cổng bình chọn (Mở/Đóng), tổng số nhóm, tổng số phiếu đã ghi nhận, số cử tri đã tham gia.
- Thanh tìm kiếm nhanh (theo tên nhóm, đề tài, tên thành viên) và bộ lọc theo trạng thái.
- Thẻ nhóm (Team Card) hiển thị: `Khối nhóm` (badge), `Tên nhóm`, `Đề tài` & mô tả ngắn, danh sách đầy đủ thành viên (đánh dấu rõ số lượng thành viên), nút **"Xem Web Demo"** (mở tab mới `rel="noopener noreferrer"` nếu Admin đã gắn link, hoặc trạng thái `"Chưa cập nhật demo"`), và nút **"Bình chọn"**.
- Thanh định danh cử tri (Voter Verification Bar / Modal): cho phép nhập `Họ và tên` + `MSSV` để xác thực phiên cử tri; sau khi xác thực thành công:
  - Hiển thị lời chào cá nhân hóa (`Xin chào <Họ và tên> — Nhóm <Tên nhóm>`).
  - Tự động khóa nút bình chọn của chính nhóm mình (`"Nhóm của bạn"`).
  - Cho phép chọn nhóm khác → mở Modal xác nhận (`"Bạn chắc chắn muốn bầu cho nhóm <Tên nhóm>? Mỗi MSSV chỉ được bình chọn 1 lần duy nhất."`) → gửi request vote → bắn hiệu ứng confetti + thông báo thành công.

### FR-04: Bảng xếp hạng & Biểu đồ Real-time (`/leaderboard` & Widget trang chủ)
- Hiển thị bảng xếp hạng các nhóm sắp xếp theo số phiếu giảm dần (hòa phiếu xếp theo thời gian đạt mốc phiếu sớm hơn hoặc thứ tự khối nhóm, hiển thị rõ đồng hạng).
- Biểu đồ thanh tiến trình (Progress Bar) hiển thị số phiếu và tỷ lệ phần trăm (`%`) với chuyển động mượt khi có phiếu mới.
- **Cập nhật Real-time:** Sử dụng Server-Sent Events (SSE) đẩy snapshot bảng xếp hạng mới ngay khi có phiếu hợp lệ hoặc khi Admin thay đổi chế độ ẩn/hiện, kèm cơ chế tự động kết nối lại (reconnect với backoff).
- **Chế độ Ẩn kết quả (Blind Mode):**
  - Khi Admin bật `hide_results = true`: API public **không** trả về số phiếu chi tiết hay thứ hạng từng nhóm (trả `votes: null`, `rank: null` ở tầng BE — tuyệt đối không chỉ ẩn bằng CSS ở FE để tránh mở DevTools xem trộm!).
  - UI hiển thị trạng thái kịch tính: tổng số phiếu toàn cuộc thi đã ghi nhận + thông điệp `"Kết quả đang được giữ bí mật cho đến khi đóng cổng"`.
  - Khi Admin tắt `hide_results = false`: SSE phát sự kiện công bố, bảng xếp hạng chạy hiệu ứng reveal đồng loạt.

### FR-05: Trang quản trị `/admin` (HttpOnly Cookie Auth)
- **Xác thực Admin:** Form đăng nhập tại `/admin/login`. Backend xác thực thông tin đăng nhập (cấu hình qua env `ADMIN_USERNAME` + `ADMIN_PASSWORD_HASH`, so sánh constant-time) và cấp cookie `voting_admin_session` với thuộc tính `HttpOnly; SameSite=Lax; Path=/` (`Secure` khi chạy HTTPS). Hỗ trợ nút Đăng xuất (xóa cookie & hủy phiên).
- **Bảng điều khiển nhanh (Control Center):**
  - Công tắc **Mở / Đóng cổng bình chọn** (`voting_open`).
  - Công tắc **Ẩn / Hiện bảng xếp hạng công khai** (`hide_results`) — Admin luôn xem được số phiếu thật trong `/admin`.
  - Nút **Đồng bộ Google Sheet ngay** + hiển thị thời gian sync gần nhất, số nhóm/cử tri đồng bộ được, và danh sách cảnh báo dữ liệu (ví dụ: `Dòng 15: Ngô Thị Kim Ngân thiếu MSSV`).
- **Quản lý thông tin sản phẩm nhóm:** Bảng danh sách 7+ nhóm cho phép chỉnh sửa trực tiếp `Đề tài`, `Mô tả ngắn`, `Link Web Demo` (validate `http://` hoặc `https://` để chống `javascript:` XSS).
- **Thống kê & Audit Log:**
  - Chỉ số tổng quan: tổng phiếu hợp lệ, tỷ lệ tham gia (`đã vote / tổng cử tri hợp lệ`), số lượt bị chặn phân theo mã lỗi (`IDENTITY_MISMATCH`, `SELF_VOTE_FORBIDDEN`, `ALREADY_VOTED`, `RATE_LIMITED`).
  - Bảng Audit Log phân trang, lọc theo kết quả (`SUCCESS` / `REJECTED`) và mã lỗi, có nút **Xuất CSV** để lưu hồ sơ cuộc thi.

### FR-06: Yêu cầu UI/UX hiện đại & Hiệu ứng chuyển cảnh đặc sắc
- **Ngôn ngữ thiết kế:** Dark Glassmorphism kết hợp Editorial Tech — nền tối sâu (`#090D16` / `#0F172A`), bề mặt kính mờ (`backdrop-blur`), viền phát sáng tinh tế (`border-white/10`), điểm nhấn gradient Cyan–Indigo–Violet hiện đại, tương phản văn bản tối thiểu WCAG AA (≥ 4.5:1).
- **Typography:** Font hỗ trợ đầy đủ dấu tiếng Việt (`Be Vietnam Pro` hoặc `Plus Jakarta Sans` cho tiêu đề & nội dung, `JetBrains Mono` cho MSSV, tỷ số và timestamp).
- **Hiệu ứng chuyển cảnh (Framer Motion):**
  1. **Page Transitions:** Chuyển mượt giữa Trang chủ, Bảng xếp hạng và trang Chi tiết/Admin.
  2. **Staggered Card Reveal:** Các thẻ nhóm xuất hiện lần lượt theo nhịp khi tải trang hoặc đổi bộ lọc.
  3. **Hover Spotlight / Tilt:** Hiệu ứng ánh sáng đi theo con trỏ (radial spotlight) và nghiêng nhẹ 3D khi hover thẻ nhóm trên desktop.
  4. **Modal Xác nhận & Confetti:** Modal spring mượt khi xác nhận phiếu; khi vote thành công, kích hoạt pháo giấy (`canvas-confetti`) kèm thẻ biên nhận phiếu bầu (Vote Receipt).
  5. **Animated Leaderboard:** Thanh progress bảng xếp hạng co giãn mượt với Framer Motion `layout` animation khi các nhóm đổi thứ hạng.
- **Accessibility & Responsive:** Tôn trọng `prefers-reduced-motion`; hiển thị đẹp, không vỡ layout hay tràn ngang từ Mobile `375px` đến Desktop `1440px+`.

---

## 6. Yêu cầu phi chức năng (Non-Functional Requirements)

- **Bảo mật:**
  - Toàn bộ xác thực chống gian lận, ẩn kết quả (Blind Mode), và phân quyền `/admin` phải được thực thi ở **Backend**; Frontend chỉ phục vụ UX.
  - Validate URL demo chỉ cho phép scheme `https://` hoặc `http://` (chống XSS).
  - Cookie phiên Admin bắt buộc `HttpOnly`, bảo vệ CSRF bằng `SameSite=Lax` + kiểm tra `Origin`/`Referer` trên các endpoint ghi của Admin.
  - Không lưu thông tin nhạy cảm hay mật khẩu vào git; toàn bộ cấu hình đưa qua biến môi trường.
- **Đồng thời & Toàn vẹn dữ liệu:**
  - Chịu được tối thiểu 50 request vote đồng thời cho cùng 1 MSSV mà chỉ duy nhất 1 request thành công (`200/201`) và 49 request còn lại nhận `409 ALREADY_VOTED`.
- **Triển khai:**
  - Đóng gói hoàn chỉnh bằng Docker (`Dockerfile` multi-stage + `docker-compose.yml`), khởi chạy môi trường phát triển chỉ bằng một lệnh.

---

## 7. MVP Scope — The Core Journey & User Stories

### Core Journey (End-to-End Flow)
> Admin mở trang `/admin` → bấm Sync Google Sheet (nạp 7 nhóm, 33 cử tri hợp lệ, báo cảnh báo dòng thiếu MSSV) → gắn Link Web Demo & Đề tài cho các nhóm → bật Mở cổng bình chọn → Sinh viên truy cập trang chủ, duyệt các nhóm & xem demo → nhập Họ tên + MSSV → thấy nhóm mình bị khóa tự vote → bầu cho 1 nhóm khác → xác nhận & nhận confetti → Bảng xếp hạng real-time cập nhật tức thì (hoặc giữ bí mật nếu bật Blind Mode) → Admin đóng cổng, công bố kết quả và xuất Audit Log.

### Prioritized User Stories

#### Story S1 — API Contract & Schema nền tảng (Contract-First)
**Story:** As a developer, I want a single versioned API & event schema with generated Go and TypeScript clients so that backend and frontend teams can build in parallel with compile-time type safety.
**Acceptance criteria:**
- [ ] File `.proto` định nghĩa đầy đủ các service: Public (`ListTeams`, `VerifyVoter`, `CastVote`, `GetLeaderboard`, `ListPublicAuditLogs`), Admin (`AdminLogin`, `AdminLogout`, `GetAdminStatus`, `UpdateSettings`, `SyncSheet`, `UpdateTeamMetadata`, `ListAdminAuditLogs`) và payload sự kiện SSE `LeaderboardEvent`.
- [ ] Sinh tự động code Go (`protoc-gen-go`, `protoc-gen-go-grpc`, `protoc-gen-grpc-gateway`) và OpenAPI + TypeScript client (`openapi-typescript` / typed client + Zod schemas) không chỉnh sửa tay.
- [ ] CI chạy kiểm tra `buf lint` / codegen drift + `go vet` + `tsc --noEmit` đều pass xanh.
**Priority:** P0 (MVP)

#### Story S2 — Đồng bộ Google Sheet CSV, Forward-Fill & Persistent Storage (BE)
**Story:** As an admin, I want the system to sync teams and students from the live Google Sheet CSV with caching and override preservation so that registration changes propagate accurately without wiping manually added demo links.
**Acceptance criteria:**
- [ ] Parser đọc đúng header ở dòng 5 (cột B–G), bỏ cột A và bảng thống kê cột I–K, forward-fill `Khối nhóm`, `Tên nhóm`, `Đề tài` trong phạm vi từng khối nhóm.
- [ ] Chạy test với bản CSV thực tế của cuộc thi: nạp đúng **7 nhóm**, **34 thành viên**, **33 cử tri hợp lệ**, bỏ qua dòng trống STT 5 của Nhóm 5 (`FreeFive`), trim khoảng trắng thừa ở `Ngô Thị Kim Ngân ` và `SS204050 `, và tạo đúng 1 `sync_warning` cho thành viên thiếu MSSV.
- [ ] Khi đồng bộ lại, các trường `demo_url`, `description`, và `topic` đã được Admin override vẫn được giữ nguyên.
- [ ] Endpoint `GET /api/v1/teams` trả dữ liệu từ cache (TTL 60s) và tự động làm mới cache sau mỗi lần sync hoặc chỉnh sửa.
**Priority:** P0 (MVP)

#### Story S3 — Xác thực chống gian lận (Anti-Cheating), Atomic Voting & Audit Log (BE)
**Story:** As an organizer, I want strict server-side identity matching, anti-self-vote, one-vote-per-MSSV with concurrency locking, rate limiting, and audit logging so that every recorded vote is 100% legitimate.
**Acceptance criteria:**
- [ ] `POST /api/v1/voters/verify` và `POST /api/v1/votes` chuẩn hóa Unicode NFC, trim/collapse khoảng trắng, so sánh không phân biệt hoa/thường; trả `403 IDENTITY_MISMATCH` nếu không khớp cặp `(Họ và tên, MSSV)` hợp lệ.
- [ ] Backend tự tra cứu nhóm của cử tri từ DB (bỏ qua mọi trường team của cử tri do client gửi); trả `403 SELF_VOTE_FORBIDDEN` nếu trùng nhóm đích.
- [ ] Gửi 20 request `POST /api/v1/votes` đồng thời cùng 1 MSSV → đúng **1** request thành công (`201`/`200`), **19** request trả `409 ALREADY_VOTED`, DB chỉ ghi đúng 1 dòng phiếu.
- [ ] Khi cổng đóng (`voting_open = false`), `POST /api/v1/votes` trả `403 VOTING_CLOSED`.
- [ ] Vượt ngưỡng rate limit theo IP trả `429 RATE_LIMITED`; mọi lượt vote thành công và bị từ chối đều ghi vào `audit_logs` (public API chỉ trả MSSV dạng masked như `SE20****38`).
**Priority:** P0 (MVP)

#### Story S4 — Giao diện Showcase danh sách nhóm & Hiệu ứng Framer Motion (FE)
**Story:** As a student/visitor, I want a modern, responsive showcase of all competing teams with smooth transitions and demo links so that I can explore every project comfortably on desktop or mobile.
**Acceptance criteria:**
- [ ] Giao diện Dark Glassmorphism / Editorial Tech hiển thị đầy đủ 7+ nhóm (tên nhóm, khối nhóm, đề tài, danh sách thành viên, nút mở link web demo, nút bình chọn).
- [ ] Tìm kiếm real-time theo tên nhóm/đề tài/thành viên và responsive sạch từ `375px` đến `1440px+`.
- [ ] Có hiệu ứng Framer Motion: page transitions, staggered card reveal, hover spotlight/tilt, và tự động tắt chuyển động nặng khi `prefers-reduced-motion` bật.
- [ ] Sử dụng 100% TypeScript strict + generated client + Zod validation (không `any`, không ép kiểu `as`).
**Priority:** P0 (MVP)

#### Story S5 — Luồng Bình chọn & UX Chống gian lận (FE)
**Story:** As a student voter, I want to verify my name and MSSV, immediately see my own team locked from self-voting, confirm my choice, and celebrate with confetti so that voting feels clear, fair, and rewarding.
**Acceptance criteria:**
- [ ] Form xác thực `Họ và tên` + `MSSV` gọi API verify; hiển thị thông báo lỗi cụ thể tương ứng `IDENTITY_MISMATCH`, `ALREADY_VOTED`, `VOTING_CLOSED`, `RATE_LIMITED`.
- [ ] Sau khi xác thực, nút bình chọn của chính nhóm sinh viên bị vô hiệu hóa với nhãn `"Nhóm của bạn — Không thể tự bình chọn"`.
- [ ] Nhấn bình chọn nhóm khác mở Modal xác nhận với Framer Motion; khi xác nhận thành công phát hiệu ứng confetti (`canvas-confetti`) và khóa trạng thái đã bình chọn.
**Priority:** P0 (MVP)

#### Story S6 — Bảng xếp hạng Real-time (SSE) & Chế độ Ẩn kết quả (BE + FE)
**Story:** As a viewer and organizer, I want a live-updating leaderboard with smooth animated progress bars and a server-enforced blind mode so that results update without refreshing while preserving suspense until reveal.
**Acceptance criteria:**
- [ ] Backend cung cấp `GET /api/v1/leaderboard` và luồng SSE `GET /api/v1/events/leaderboard` phát sự kiện trong < 1 giây mỗi khi có vote mới hoặc Admin đổi cấu hình `hide_results`/`voting_open`.
- [ ] Khi `hide_results = true`, payload API và SSE ẩn hoàn toàn số phiếu từng nhóm (`votes: null`, không rò rỉ dữ liệu qua JSON/network tab), chỉ giữ tổng phiếu toàn giải.
- [ ] Frontend hiển thị bảng xếp hạng với thanh progress chạy mượt (`layout` + spring) và tự động chuyển sang màn hình Reveal khi Admin tắt chế độ ẩn, kèm bảng Audit Log công khai đã che MSSV.
**Priority:** P0 (MVP)

#### Story S7 — Trang Quản trị `/admin` với HttpOnly Cookie Auth (BE + FE)
**Story:** As an organizer, I want a secure `/admin` dashboard protected by an HttpOnly session cookie so that I can control voting state, sync Google Sheet, attach demo links/topics, and inspect audit logs.
**Acceptance criteria:**
- [ ] `POST /api/v1/admin/login` xác thực credentials và set cookie `HttpOnly; SameSite=Lax` (không lưu token trên `localStorage`/`sessionStorage`); mọi route `/api/v1/admin/*` chưa đăng nhập trả `401`.
- [ ] Trang `/admin` cho phép: bật/tắt `voting_open`, bật/tắt `hide_results`, bấm Sync Google Sheet & xem danh sách `sync_warnings`, chỉnh sửa `demo_url` (validate `http(s)://`) & `topic` & `description` cho từng nhóm.
- [ ] Hiển thị bảng thống kê tỷ lệ cử tri đã bình chọn, thống kê lượt chặn theo mã lỗi, và bảng Audit Log có lọc + nút tải về file CSV.
**Priority:** P0 (MVP)

#### Story S8 — Đóng gói Docker, CI Pipeline & Kiểm thử E2E / Concurrency (Phase 2 / Hardening)
**Story:** As a maintainer, I want multi-stage Docker images, automated CI type/test gates, and an end-to-end verification suite so that the entire voting platform deploys reliably before event day.
**Acceptance criteria:**
- [ ] `docker compose up --build` khởi chạy đồng bộ PostgreSQL, Go API (`voting-api`), và Next.js Web (`web`) với healthcheck xanh.
- [ ] GitHub Actions CI chạy tự động trên PR: `go vet`, `go test -race ./...`, `tsc --noEmit`, Vitest unit/component tests, và kiểm tra codegen không drift.
- [ ] Kịch bản E2E Playwright kiểm chứng trọn luồng: Admin sync → gắn demo link → mở cổng → Voter tự vote bị chặn → Voter vote hợp lệ + confetti → Vote lần 2 bị chặn `409` → Leaderboard cập nhật real-time → Blind mode ẩn kết quả thực sự ở network payload.
**Priority:** P1 (Fast follow / Phase 2 hardening)

---

## 8. Later Phases (P1 / P2)

- **P1 — Mã QR Check-in / Voting nhanh tại hội trường:** Sinh QR dẫn thẳng đến trang chủ kèm bộ lọc nhóm đang thuyết trình.
- **P1 — Đa tiêu chí chấm điểm (Ban Giám Khảo vs Khán giả):** Tách trọng số phiếu BGK (60%) và phiếu Sinh viên (40%) khi quy mô cuộc thi mở rộng.
- **P2 — Đăng nhập SSO bằng email trường (`@fpt.edu.vn`):** Nâng mức xác thực từ đối chiếu `(Họ tên, MSSV)` sang Google OAuth giới hạn domain nếu cần triển khai cấp toàn trường.

---

## 9. Out of Scope

- **Đổi phiếu / Hủy phiếu sau khi đã bầu:** Cắt khỏi phạm vi để giữ logic phiếu bầu bất biến, đơn giản và tránh lạm dụng thao túng tỷ số vào phút chót.
- **Bình luận / Chat trực tiếp dưới từng sản phẩm:** Cắt để tránh yêu cầu kiểm duyệt nội dung (moderation) và giữ trọng tâm vào trình diễn & bình chọn.
- **Multi-event / Multi-tenant:** Hệ thống phục vụ 1 sự kiện AI Thực Chiến tại một thời điểm (cấu hình 1 Google Sheet); hỗ trợ nhiều sự kiện song song sẽ xem xét ở phiên bản sau.

---

## 10. Decided

*(Chưa có mục nào được xác nhận qua vòng hỏi đáp; toàn bộ yêu cầu bắt buộc đã được chủ dự án nêu trực tiếp trong đặc tả ban đầu.)*

---

## 11. Open Questions & Assumptions

| # | Câu hỏi / Giả định | Mặc định áp dụng (chưa chốt chính thức) | Cách kiểm chứng |
|---|---|---|---|
| Q1 | Thành viên thiếu MSSV trên Sheet (`Ngô Thị Kim Ngân`, Nhóm 2) có được hiển thị tên trong danh sách thành viên nhóm không? | **Có hiển thị tên** trong card nhóm, nhưng **không thể vote** và hiện cảnh báo trên `/admin` cho đến khi điền MSSV trên Sheet và bấm Sync. | Xác nhận với BTC trước giờ G. |
| Q2 | Khi đồng bộ danh sách nhóm từ Google Sheet, có cần tự động đồng bộ nền định kỳ không hay chỉ khi khởi động + khi Admin bấm Sync? | **Sync lúc khởi động + Admin bấm Sync thủ công** (tránh gọi Google Sheet quá dày gây rate-limit từ Google). | Xác nhận trong sprint review. |
| Q3 | Số lượng phiếu tối đa mỗi MSSV là đúng 1 phiếu cho 1 nhóm duy nhất (Single Choice) hay nhiều nhóm? | **Đúng 1 phiếu cho 1 nhóm duy nhất** (khớp yêu cầu "Mỗi MSSV chỉ được vote đúng 1 lần"). | Đã nêu rõ trong yêu cầu. |
| Q4 | Môi trường deploy thực tế dùng Reverse Proxy có HTTPS (Vercel/Cloudflare/Caddy/Nginx) không? | **Giả định có HTTPS ở production** (`COOKIE_SECURE=true` qua env var, mặc định `false` khi chạy `localhost` HTTP dev). | Cấu hình qua biến môi trường khi deploy. |
| Q5 | Có cần giữ nút Reset toàn bộ phiếu bầu (test trước giờ G) trong `/admin` không? | **Không bật mặc định ở bản production** (hoặc chỉ bật khi `ALLOW_ADMIN_RESET=true` ở môi trường staging/dev để tránh bấm nhầm xóa dữ liệu thật). | Xác nhận với BTC trước ngày thi. |
