# SỔ TAY ÔN TẬP BẢO VỆ ĐỒ ÁN (THEO 4 TẦNG ƯU TIÊN)

Tài liệu này giúp bạn nắm chắc toàn bộ đồ án từ tổng quan đến mã nguồn để tự tin trả lời hội đồng, **học từ Tầng 1 → Tầng 4**.

---

## TẦNG 1 — HIỂU HỆ THỐNG (Bắt buộc nắm vững 100%)

### 1. Hệ thống giải quyết vấn đề gì?
- Giải quyết bài toán **quản lý bán hàng đa kênh** (bán trực tiếp tại quầy **POS** + bán trực tuyến **`/shop`**) trên **cùng một kho hàng thống nhất**.
- Khắc phục 3 điểm yếu của phần mềm bán hàng thông thường:
  1. **Bán âm kho** khi nhiều người đặt cùng lúc.
  2. **Không giải trình được số liệu** (tại sao tồn kho hiện tại là con số này, tồn kho tuần trước là bao nhiêu).
  3. **Sửa/xóa dấu vết** làm mất minh bạch khi kiểm toán.

### 2. Có những vai trò người dùng nào?
- **5 vai trò nội bộ** (gắn theo từng cửa hàng trong `store_memberships`):
  1. **Chủ cửa hàng (`owner`)**: Toàn quyền + quản lý nhân viên/phân quyền (không thể tự xóa `owner` cuối cùng).
  2. **Quản lý (`manager`)**: Bán hàng, sản phẩm/SKU, kho, khách hàng, báo cáo, trí tuệ vận hành.
  3. **Thu ngân (`cashier`)**: Bán tại quầy POS, duyệt/hủy đơn online, thu tiền, khách hàng.
  4. **Nhân viên kho (`stock_clerk`)**: Nhập kho, điều chỉnh tồn, nhập CSV, xem sổ kho.
  5. **Kế toán (`accountant`)**: Xem báo cáo doanh số, công nợ, sổ kho.
- **Khách mua trực tuyến**: Xem sản phẩm tự do tại `/shop`, phải **đăng nhập** mới đặt được hàng và xem trạng thái đơn trong **Hồ sơ (`/profile`)**.

### 3. Các module liên kết với nhau thế nào?
- **Danh mục (`products`, `product_variants`)**: Dùng chung toàn hệ thống.
- **POS & Storefront (`/shop`)**: Đều đọc giá & kiểm tra tồn khả dụng (`on_hand - reserved`) từ `inventory_balances`.
- **Đơn hàng (`sales_orders`)**: Khi tạo đơn sẽ giữ tồn (`inventory_reservations`); khi hoàn tất (`fulfilled`) mới trừ kho thật và ghi sổ (`inventory_ledger`).
- **Trí tuệ Vận hành & Trợ lý AI**: Đọc dữ liệu từ `sales_orders`, `inventory_balances`, `inventory_ledger`, `payments` để phân tích và trả lời câu hỏi.

### 4. Kiến trúc Frontend → Backend → Database?
- **Nguyên tắc vàng**: *"Trình duyệt chỉ được ĐỌC, không bao giờ được GHI trực tiếp vào bảng đơn hàng/kho/tiền."*
- **Luồng đi**:
  - **Đọc dữ liệu**: `React (TanStack Query)` $\rightarrow$ `Supabase Data API` $\rightarrow$ `PostgreSQL (RLS tự lọc theo cửa hàng)`.
  - **Ghi nhạy cảm**: `React` $\rightarrow$ `Edge Functions (Deno)` (kiểm tra JWT + quyền) $\rightarrow$ `PostgreSQL RPC` (xử lý giao dịch nguyên tử).

---

## TẦNG 2 — HIỂU LUỒNG NGHIỆP VỤ (Bắt buộc thuộc lòng)

> **Công thức cốt lõi cần nhớ**: `Tồn khả dụng = on_hand (thực có) - reserved (đang giữ cho đơn)`

1. **Tạo đơn POS**:
   - Thu ngân chọn hàng $\rightarrow$ Tạo đơn ở trạng thái **`confirmed` (đã xác nhận ngay)**.
   - Kho **tăng `reserved`** (chưa trừ `on_hand`), tạo `inventory_reservations` (`active`). Nếu có thu tiền ngay thì ghi vào `payments`.
   - Khi giao hàng xong bấm **Hoàn tất (`fulfilled`)**: Giảm cả `on_hand` và `reserved`, chuyển reservation $\rightarrow$ `consumed`, ghi sổ kho `inventory_ledger` (`sale`).
2. **Đặt hàng Online (`/shop`)**:
   - Khách xem hàng không cần đăng nhập $\rightarrow$ Đăng nhập để đặt đơn.
   - Đơn tạo ở trạng thái **`pending_confirmation` (chờ xác nhận)** và **giữ tồn (`reserved` tăng)**.
   - Cửa hàng vào màn hình Đơn hàng bấm **Duyệt (`confirmed`)** $\rightarrow$ sau đó **Hoàn tất (`fulfilled`)**.
3. **Giữ chỗ và giải phóng tồn kho**:
   - Giữ chỗ để 2 khách không mua trùng món hàng cuối cùng.
   - Giải phóng xảy ra khi **Hủy đơn** hoặc dùng **Inventory Firewall** giải phóng đơn giữ tồn quá hạn (*Zombie Reservations*).
4. **Thanh toán nhiều đợt**:
   - Một đơn hàng (`confirmed` hoặc `fulfilled`) có thể thu tiền nhiều lần (`cash` hoặc `bank_transfer`) qua `record_order_payment`.
   - Hệ thống **chặn không cho thu vượt quá** `total_amount` của đơn.
5. **Nhập kho và điều chỉnh kho**:
   - Nhập (`receipt`) hoặc Điều chỉnh (`adjustment`) **bắt buộc nhập Lý do (1–500 ký tự)**.
   - Hỗ trợ nhập lô CSV tối đa **200 dòng** (Edge Function chạy song song 10 dòng/lần).
6. **Hủy đơn**:
   - Chỉ hủy được đơn chưa hoàn tất (`pending_confirmation` hoặc `confirmed`).
   - Đổi trạng thái đơn $\rightarrow$ `cancelled`, đổi reservation $\rightarrow$ `released`, **giảm `reserved`** (trả lại tồn khả dụng).

---

## TẦNG 3 — HIỂU KỸ THUẬT CỐT LÕI (Dùng để ghi điểm với Hội đồng)

Nếu thầy cô hỏi: *"Làm sao em đảm bảo hệ thống không bị lỗi dữ liệu?"*, hãy trả lời bằng 6 từ khóa sau:

1. **Transaction & ACID**: Mọi bước (tạo đơn + tạo dòng hàng + giữ tồn + thu tiền + ghi audit) nằm chung trong **1 Transaction** của PostgreSQL RPC. Lỗi 1 bước là **Rollback toàn bộ**, không có chuyện tạo đơn xong mà quên trừ tồn.
2. **`SELECT ... FOR UPDATE`**: Khi giữ/trừ tồn, PostgreSQL **khóa dòng tồn kho lại** cho đến khi giao dịch xong, các giao dịch khác phải chờ $\rightarrow$ **Chống bán âm kho tuyệt đối**. Khóa theo **thứ tự `variant_id` tăng dần** để tránh Deadlock.
3. **Idempotency Key**: Mỗi lần bấm nút Tạo đơn/Thanh toán/Nhập kho, Frontend gửi kèm 1 mã UUID duy nhất (`idempotency_key`). Nếu mạng lag bấm 2 lần, DB kiểm tra thấy key đã tồn tại $\rightarrow$ trả lại kết quả cũ, **không tạo trùng đơn**.
4. **RLS (Row-Level Security) & RBAC**:
   - Giao diện React ẩn/hiện menu chỉ là UX.
   - Bảo mật thật nằm ở **RLS** (khóa dữ liệu theo `store_id`) và **Edge Functions** (kiểm tra bảng `store_memberships` trước khi cho chạy RPC).
5. **Trigger & Audit Trail**:
   - Bảng `audit_events` lưu vết Ai làm gì, lúc nào, từ đâu (`pos`/`shop`/`inventory`), kèm **trạng thái Trước → Sau (`state_before` / `state_after`)**.
   - Gắn **Trigger DB chặn 100% lệnh `UPDATE` và `DELETE`** $\rightarrow$ Dữ liệu lịch sử không thể bị sửa.
6. **Inventory Ledger (Sổ kho bất biến)**:
   - Mọi biến động (+ nhập, - xuất, điều chỉnh) chỉ được phép **ghi thêm (`INSERT`)**, cũng bị Trigger chặn sửa/xóa.
   - Nhờ sổ kho này mà làm được **Time Machine** (tua ngược thời gian tính tồn quá khứ) và **Data Genealogy** (giải trình nguồn gốc số tồn).

---

## TẦNG 4 — HIỂU CODE (Đọc đúng chỗ trọng tâm, không đọc lan man)

Khi cần chỉ code cho hội đồng xem, mở đúng các file sau:

1. **Đọc các RPC quan trọng** (trong `supabase/migrations/`):
   - `create_and_reserve_order`: Tạo đơn POS + giữ tồn + thanh toán đầu.
   - `create_storefront_order_for_user` & `confirm_storefront_order`: Đặt và duyệt đơn `/shop`.
   - `complete_sales_order` & `cancel_sales_order`: Xuất kho thật / Hủy nhả tồn.
   - `record_inventory_movement`: Nhập/điều chỉnh kho + ghi `inventory_ledger`.
   - Nhóm Intelligence RPCs: `get_inventory_as_of`, `explain_inventory_genealogy`, `detect_inventory_anomalies`, `simulate_inventory_scenario`, `get_business_copilot_insights`, `firewall_release_zombie_reservations`.
2. **Đọc Edge Functions** (`supabase/functions/`):
   - [create-order/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/create-order/index.ts): Kiểm tra quyền `sales.create`, validate giỏ hàng, gọi `create_and_reserve_order`.
   - [manage-operations/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/manage-operations/index.ts): Điều phối 6 action (`inventory_movement`, `inventory_movement_batch`, `record_payment`, `confirm_order`, `complete_order`, `cancel_order`).
   - [storefront/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/storefront/index.ts): `auth: "none"`, `catalog` công khai, `checkout` đọc Bearer token thủ công.
3. **Cách gọi API từ React**:
   - [App.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/App.tsx): Quản lý đăng nhập, quyền cửa hàng, chuyển màn hình.
   - [useStoreData.ts](file:///c:/Users/Duc/he-thong-ban-hang/web/src/hooks/useStoreData.ts): Nơi tập trung các `useQuery` (TanStack Query) đọc dữ liệu và `invalidateQueries` sau khi gọi Edge Function.
4. **Luồng Function Calling của Trợ lý AI**:
   - Backend: [ai-assistant/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/ai-assistant/index.ts) — Khai báo mảng `TOOLS` (8 hàm), vòng lặp `while` gọi Gemini `streamGenerateContent` $\rightarrow$ nếu có `functionCall` thì chạy RPC trong `executeTool()` rồi gửi `functionResponse` lại cho Gemini $\rightarrow$ stream `delta` qua SSE về client và lưu vào `ai_messages`.
   - Frontend: [useAiAssistant.ts](file:///c:/Users/Duc/he-thong-ban-hang/web/src/hooks/useAiAssistant.ts) — Gửi `POST` và đọc SSE stream (`tool_start`, `delta`, `done`, `error`) để hiển thị chữ chạy theo thời gian thực.
