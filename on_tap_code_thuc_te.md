# TÀI LIỆU ÔN BẢO VỆ ĐỒ ÁN TỪ SOURCE CODE THỰC TẾ

Tài liệu này đi thẳng vào **code thật của dự án** để bạn hiểu bản chất từng dòng xử lý, không dùng thuật ngữ lý thuyết suông. Mỗi module gồm đúng 4 phần: **Code Walkthrough**, **Technical Explanation**, **Defense Questions** và **Practical Test**.

---

## MODULE 1: TẠO ĐƠN TẠI QUẦY (POS)

**File chính**: [create-order/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/create-order/index.ts)

### 1. Code Walkthrough
- **Dòng 40–107 (`parseOrderBody`)**: Nhận dữ liệu thô (`unknown`) từ trình duyệt, kiểm tra từng trường: `store_id`, `warehouse_id`, `idempotency_key` phải đúng định dạng UUID; `items` phải là mảng từ 1 đến 100 phần tử; `quantity` là số nguyên dương; `paid_amount` là số nguyên không âm.
- **Dòng 124–133**: Dùng `withSupabase({ auth: "user" })` để tự động giải mã JWT token. Lấy `userId` từ `ctx.userClaims?.id` (tuyệt đối không tin `user_id` gửi từ body).
- **Dòng 162–188**: Query bảng `store_memberships` xem `userId` có đang `is_active = true` ở `store_id` đó không, và `role === "owner"` hoặc mảng `permissions` có chứa `"sales.create"` không. Không có thì trả HTTP `403`.
- **Dòng 192–202**: Gọi hàm SQL `create_and_reserve_order` qua `ctx.supabaseAdmin.rpc(...)`, truyền vào danh sách `items` (chỉ gồm `variant_id` và `quantity`, **không truyền giá bán**).
- **Dòng 109–121 (`databaseErrorResponse`)**: Bắt mã lỗi Postgres (`42501` $\rightarrow$ 403, `23505` $\rightarrow$ 409, lỗi dữ liệu/tồn kho $\rightarrow$ 400) để không lộ câu thông báo lỗi thô của DB ra ngoài.

### 2. Technical Explanation
- **Tại sao không nhận giá bán từ trình duyệt?** Nếu nhận `unit_price` từ frontend, người dùng có thể mở DevTools sửa giá từ 500.000đ thành 1.000đ. Hàm `create_and_reserve_order` trong Postgres sẽ tự tra bảng `product_variants` để lấy giá gốc.
- **Tại sao dùng `idempotency_key`?** Khi thu ngân bấm nút Tạo đơn lúc mạng chập chờn, trình duyệt có thể gửi request 2 lần. Cùng một `idempotency_key`, hàm Postgres kiểm tra thấy đã xử lý rồi thì trả về `order_id` cũ thay vì tạo thêm đơn thứ 2.
- **Cách giữ tồn kho trong Postgres**: Khi tạo đơn POS, code SQL khóa các dòng `inventory_balances` cần mua (`SELECT ... FOR UPDATE`), kiểm tra `on_hand - reserved >= quantity`, rồi tăng cột `reserved` lên. Nếu 2 thu ngân bấm mua cùng món hàng cuối cùng, người đến sau phải đợi người trước xong mới được kiểm tra tiếp.

### 3. Defense Questions
- **Hỏi**: *Nếu thu ngân mở DevTools sửa số lượng thành `-5` hoặc giá tiền thành `0` thì sao?*
  - **Đáp**: `parseOrderBody` ở dòng 85–86 chặn ngay số lượng $\le 0$ và không phải số nguyên. Còn giá tiền thì frontend không được gửi lên, server tự lấy từ bảng `product_variants` trong DB.
- **Hỏi**: *Tại sao Edge Function lại dùng `ctx.supabaseAdmin` (bỏ qua RLS) để gọi RPC?*
  - **Đáp**: Vì trước khi gọi RPC (dòng 162–188), Edge Function đã tự kiểm tra bảng `store_memberships` theo `userId` lấy từ JWT rồi mới gọi `create_and_reserve_order` và truyền `p_actor_id: userId` vào để ghi vết.

### 4. Practical Test
- **Test gửi trùng đơn**: Mở tab **Network** trong DevTools khi bấm Tạo đơn POS, copy request đó thành `curl` hoặc Replay lại 2 lần liên tiếp với cùng `idempotency_key`. Kết quả: chỉ có 1 đơn được tạo, tồn `reserved` chỉ tăng 1 lần.
- **Test mua quá tồn**: Thử đặt số lượng lớn hơn `on_hand - reserved` (hoặc mở 2 tab POS cùng đặt món chỉ còn 1 cái). Một tab thành công, tab còn lại nhận mã lỗi `400` với thông báo kiểm tra tồn kho.

---

## MODULE 2: QUẢN LÝ KHO, ĐƠN HÀNG & NHẬP LÔ CSV

**File chính**: [manage-operations/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/manage-operations/index.ts)

### 1. Code Walkthrough
- **Dòng 3–9 & 40–48 (`getRequiredPermission`)**: Gom 6 thao tác vào 1 Edge Function và map quyền tương ứng:
  - `inventory_movement`, `inventory_movement_batch` $\rightarrow$ yêu cầu `"inventory.manage"`.
  - `record_payment` $\rightarrow$ yêu cầu `"payments.manage"`.
  - `confirm_order`, `complete_order`, `cancel_order` $\rightarrow$ yêu cầu `"orders.manage"`.
- **Dòng 107–147**: Kiểm tra đầu vào chặt chẽ theo từng `action`:
  - Nhập/điều chỉnh kho bắt buộc `note` dài từ 1 đến 500 ký tự, `quantity_delta` khác `0`.
  - Nhập lô CSV (`inventory_movement_batch`) giới hạn mảng `rows` từ 1 đến 200 dòng.
  - Thu tiền (`record_payment`) bắt buộc `amount > 0` và chỉ nhận `"cash"` hoặc `"bank_transfer"`.
- **Dòng 170–241 (Xử lý nhập lô CSV)**:
  - Kiểm tra trùng `row_id` bằng `seenRowIds = new Set()`.
  - **Dòng 212–214**: Chia 200 dòng thành từng cụm **10 dòng (`slice(start, start + 10)`)**, dùng `Promise.all` chạy song song 10 dòng/lần gọi `record_inventory_movement`, trả về kết quả thành công/thất bại riêng cho từng dòng (`results`).

### 2. Technical Explanation
- **Tại sao chia cụm 10 dòng khi nhập CSV?** Nếu chạy tuần tự 200 dòng thì mất thời gian (dễ timeout HTTP). Nếu chạy `Promise.all` cả 200 dòng cùng lúc sẽ làm nghẽn kết nối tới Postgres. Chia từng cụm 10 dòng vừa nhanh, vừa an toàn kết nối, và dòng nào lỗi (ví dụ sai SKU) chỉ báo lỗi dòng đó (`row_id`), các dòng hợp lệ khác vẫn nhập kho bình thường.
- **Tại sao bắt buộc nhập `note` khi điều chỉnh kho?** Để tránh nhân viên tự ý tăng/giảm tồn kho mà không để lại lý do trên sổ kho `inventory_ledger`.

### 3. Defense Questions
- **Hỏi**: *Nếu file CSV có 100 dòng, đến dòng thứ 50 bị lỗi thì 49 dòng trước có bị mất không?*
  - **Đáp**: Không, mỗi dòng chạy qua `record_inventory_movement` độc lập với `idempotency_key` riêng. Kết quả trả về mảng `results` chỉ rõ dòng nào `success: true`, dòng nào `success: false` kèm lý do (`inventoryErrorMessage`, dòng 61–68) để người dùng sửa đúng dòng lỗi và gửi lại.
- **Hỏi**: *Thu ngân cố tình gọi `record_payment` với số tiền lớn hơn tổng đơn hàng thì sao?*
  - **Đáp**: RPC `record_order_payment` trong Postgres sẽ kiểm tra tổng đã thu + số tiền mới $\le$ `total_amount`. Nếu vượt quá sẽ ném lỗi Postgres và dòng 55–56 trả về HTTP `400`.

### 4. Practical Test
- **Test nhập điều chỉnh kho thiếu lý do**: Bỏ trống ô lý do hoặc gửi toàn dấu cách $\rightarrow$ bị chặn ngay ở dòng 116 (`note.trim().length < 1`) trả về `400`.
- **Test giảm tồn thấp hơn số đang giữ**: Có đơn đang giữ `reserved = 5`, `on_hand = 5`. Thử điều chỉnh `quantity_delta = -1` $\rightarrow$ Postgres ném lỗi ràng buộc `23514` và hàm `inventoryErrorMessage` (dòng 64) trả về `"Không thể giảm tồn thấp hơn số đang giữ."`.

---

## MODULE 3: CỬA HÀNG TRỰC TUYẾN (`/shop`)

**File chính**: [storefront/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/storefront/index.ts)

### 1. Code Walkthrough
- **Dòng 92 (`withSupabase({ auth: "none" })`)**: Tắt kiểm tra JWT tự động của wrapper vì endpoint này phục vụ cả khách chưa đăng nhập.
- **Dòng 109–186 (`action: "catalog"`)**:
  - Tìm cửa hàng đang `is_active = true` có cấu hình `storefront_warehouse_id`.
  - Dùng `Promise.all` (dòng 137) lấy song song `products`, `product_variants` và `inventory_balances` tại kho đó.
  - **Dòng 176**: Tính `available = Math.max(0, on_hand - reserved)` trước khi trả về cho khách xem.
- **Dòng 188–241 (`action: "checkout"`)**:
  - **Dòng 188–197**: Tự đọc header `Authorization: Bearer ...` và gọi `ctx.supabaseAdmin.auth.getUser(accessToken)`. Nếu chưa đăng nhập thì trả `401`.
  - **Dòng 199–211**: Gọi RPC `create_storefront_order_for_user` với `p_user_id: userId` để gắn đơn hàng với tài khoản khách hàng, đặt trạng thái `pending_confirmation` và giữ tồn kho.

### 2. Technical Explanation
- **Tại sao lại để `auth: "none"` rồi lại tự check `Bearer` ở trong code?** Vì `storefront` dùng chung cho 2 việc: `catalog` phải mở công khai để khách vãng lai xem hàng được, còn `checkout` bắt buộc biết chính xác ai đang đặt để lưu lịch sử đơn vào trang Hồ sơ (`/profile`) của họ.
- **Khác biệt giữa đơn POS và đơn `/shop`**: Đơn POS tạo là `confirmed` ngay (thu ngân đang đứng trước mặt khách). Đơn `/shop` tạo là `pending_confirmation` (chờ nhân viên cửa hàng xác nhận). Cả hai đều giữ tồn (`reserved` tăng) để không bị bán trùng.

### 3. Defense Questions
- **Hỏi**: *Khách chưa đăng nhập có thể tự gọi API `checkout` để tạo đơn ảo làm kẹt tồn kho không?*
  - **Đáp**: Không, dòng 190–196 bắt buộc phải có `accessToken` hợp lệ từ Supabase Auth mới chạy tới bước tạo đơn. Ngoài ra `parseBody` (dòng 71) giới hạn mỗi món tối đa 99 sản phẩm/lần đặt.
- **Hỏi**: *Nếu khách đặt xong rồi cửa hàng bấm Hủy đơn thì tồn kho thế nào?*
  - **Đáp**: Khi bấm Hủy (`cancel_sales_order`), Postgres đổi trạng thái đơn thành `cancelled`, đổi bản ghi giữ tồn thành `released` và trừ ngược lại cột `reserved` để trả hàng về `available`.

### 4. Practical Test
- **Test xem hàng khi chưa đăng nhập**: Mở tab ẩn danh vào `/shop`, kiểm tra tab Network thấy `storefront` (`action: "catalog"`) trả về `200` bình thường.
- **Test đặt hàng & duyệt đơn**: Đăng nhập tài khoản khách đặt 1 món (thấy `available` giảm đi ngay). Mở màn hình quản trị kiểm tra đơn ở trạng thái `Chờ xác nhận`, bấm **Hủy đơn** rồi quay lại `/shop` tải lại trang $\rightarrow$ số `available` tăng trở lại như cũ.

---

## MODULE 4: NHẬT KÝ KIỂM TOÁN & SỔ KHO BẤT BIẾN

**File chính**: [20261121055300_unified_audit_events.sql](file:///c:/Users/Duc/he-thong-ban-hang/supabase/migrations/20261121055300_unified_audit_events.sql)

### 1. Code Walkthrough
- **Dòng 3–22**: Tạo bảng `audit_events` lưu `store_id`, `entity_type`, `entity_id`, `action`, `actor_id`, `source`, `state_before` (`jsonb`), `state_after` (`jsonb`), `reason`.
- **Dòng 37–51 (Trigger chống sửa/xóa)**:
  - Hàm `prevent_audit_events_mutation()` ném ngoại lệ `errcode = '42501'` với thông báo `'audit_events is append-only and cannot be updated or deleted'`.
  - Trigger `trg_prevent_audit_events_mutation` gắn `before update or delete on public.audit_events`.
- **Dòng 54–78**: Bật RLS, chỉ cấp quyền `SELECT` cho `authenticated` (dòng 77), và thu hồi toàn bộ `INSERT, UPDATE, DELETE` từ `authenticated, anon, public` (dòng 78). Chỉ các RPC `security definer` mới được phép ghi vào bảng này.

### 2. Technical Explanation
- **Tại sao thu hồi quyền `INSERT` ở bảng rồi lại gắn thêm Trigger chặn `UPDATE`/`DELETE`?** Thu hồi quyền trên role `authenticated` là để chặn người dùng gọi API sửa trực tiếp. Gắn thêm Trigger là lớp khóa thứ hai: ngay cả khi có lỗi phân quyền hoặc ai đó dùng quyền admin chạy SQL nhầm, Trigger vẫn chặn đứng mọi lệnh sửa/xóa lịch sử.
- **Cách hoạt động của Time Machine (`get_inventory_as_of`)**: Bảng `inventory_balances` chỉ lưu tồn kho *hiện tại*. Muốn biết tồn kho *7 ngày trước*, hàm SQL lấy tổng `quantity_delta` trong sổ kho `inventory_ledger` từ đầu đến mốc thời gian đó (vì `inventory_ledger` cũng bị khóa chống sửa/xóa y hệt `audit_events`).

### 3. Defense Questions
- **Hỏi**: *Nhân viên lỡ nhập sai số lượng kho thì có vào sửa lại dòng cũ được không?*
  - **Đáp**: Không sửa được dòng cũ vì bị Trigger chặn. Nhân viên phải tạo một dòng điều chỉnh mới (`adjustment`) ghi rõ lý do để bù trừ, nhờ vậy mọi sai sót và sửa sai đều còn dấu vết.

### 4. Practical Test
- **Test khóa bất biến**: Mở SQL Editor trên Supabase chạy thử `DELETE FROM public.audit_events;` hoặc `UPDATE public.inventory_ledger SET quantity_delta = 999;`. Hệ thống lập tức báo lỗi `42501: ... is append-only and cannot be updated or deleted`.

---

## MODULE 5: TRỢ LÝ AI (`ai-assistant`)

**File chính**: [ai-assistant/index.ts](file:///c:/Users/Duc/he-thong-ban-hang/supabase/functions/ai-assistant/index.ts)

### 1. Code Walkthrough
- **Dòng 70–240 (`TOOLS`)**: Khai báo 8 công cụ cho Gemini API (`get_store_report`, `get_paid_order_products`, `get_recommendations`, `get_copilot_insights`, `detect_anomalies`, `simulate_scenario`, `get_inventory_as_of`, `search_products_variants`).
- **Dòng 450–580 (`executeTool`)**: Khi Gemini yêu cầu gọi hàm nào, `switch (name)` sẽ gọi đúng RPC hoặc query bảng tương ứng, truyền cứng `store_id` và `warehouse_id` đã xác thực của người dùng.
- **Dòng 683–768 (Vòng lặp Stream & Function Calling)**:
  - Đọc stream từ Gemini (`streamGenerateContent`).
  - Nếu có `part.text`: gửi ngay `sseEvent("delta", { text })` về trình duyệt (dòng 713).
  - Nếu có `part.functionCall`: gom vào `roundFunctionCalls`, gửi `sseEvent("tool_start", { name })` cho UI biết đang tra cứu (dòng 742), chạy `executeTool`, rồi đẩy kết quả (`functionResponse`) vào mảng `history` để gửi lại cho Gemini trả lời tiếp.
- **Dòng 777–784**: Lưu câu trả lời cuối cùng và danh sách `tool_calls_used` vào bảng `ai_messages`, rồi gửi `sseEvent("done", ...)`.

### 2. Technical Explanation
- **Làm sao AI không bịa số liệu doanh thu/tồn kho?** Trong prompt hệ thống và cấu hình `TOOLS`, AI không có dữ liệu cửa hàng sẵn. Muốn trả lời câu hỏi số liệu, bắt buộc nó phải phát ra `functionCall`, Edge Function chạy SQL thật trong Postgres lấy JSON trả về cho nó đọc rồi mới diễn đạt thành câu trả lời.
- **Tại sao dùng SSE (`text/event-stream`) thay vì trả JSON một cục?** Vì nếu AI gọi 2–3 tool rồi mới viết câu trả lời, đợi xong hết mới trả về thì người dùng sẽ tưởng web bị treo. SSE giúp hiện chữ *"Đang tra cứu..."* (`tool_start`) và chữ chạy ra từng từ (`delta`) ngay lập tức.

### 3. Defense Questions
- **Hỏi**: *Người dùng ở Cửa hàng A hỏi Trợ lý AI thì AI có đọc nhầm dữ liệu của Cửa hàng B không?*
  - **Đáp**: Không. Edge Function kiểm tra quyền `store_memberships` cho `store_id` gửi lên, và bên trong `executeTool` (dòng 494–563) mọi RPC và câu query đều lọc cứng theo `store_id` và `warehouse_id` đó.
- **Hỏi**: *Nếu API của Gemini bị quá tải (lỗi 503) hoặc rớt mạng giữa chừng thì sao?*
  - **Đáp**: Code có vòng lặp retry khi gặp lỗi 503 (dòng 650 chờ `750 * (attempt + 1)` ms). Nếu vẫn lỗi thì gửi `sseEvent("error", ...)` về UI để hiện thông báo thân thiện thay vì treo giao diện.

### 4. Practical Test
- **Test gọi Tool thật**: Mở Trợ lý AI trên web, mở tab **Network** (lọc `ai-assistant`), gõ: *"Kiểm tra giúp tôi có đơn nào giữ tồn quá hạn hoặc sản phẩm nào sắp hết hàng không?"*.
- **Quan sát kết quả**: Trong phần EventStream của trình duyệt sẽ thấy tuần tự: `event: tool_start` (`{"name":"detect_anomalies"}`) $\rightarrow$ nhiều `event: delta` $\rightarrow$ `event: done` (`"tool_calls_used":["detect_anomalies"]`). Số liệu AI trả lời khớp 100% với tab **Inventory Detective** trong màn hình Trí tuệ Vận hành.
