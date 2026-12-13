# SYSTEM ARCHITECTURE & CODEBASE ANALYSIS (Tài liệu phân tích hệ thống)

Tài liệu này tổng hợp toàn bộ phân tích chi tiết về kiến trúc, lược đồ cơ sở dữ liệu (PostgreSQL), RPCs, Edge Functions, Frontend (React 19), bảo mật phân quyền (RBAC/RLS) và 6 phân hệ nâng cao (Intelligence & Audit Engine) để các AI Agent/Developer kế thừa trực tiếp, **không cần phân tích lại từ đầu trong mỗi phiên làm việc (session)**.

---

## 1. TỔNG QUAN DỰ ÁN & CÔNG NGHỆ

- **Loại hình**: Hệ thống bán hàng (POS tại quầy + Quản lý chuỗi cửa hàng/kho + Online Storefront `/shop` + Hệ thống Trí tuệ vận hành).
- **Frontend**: React 19, TypeScript, Vite, TanStack Query v5, React Hook Form, Lucide React, Oxlint.
  - Vị trí: `web/`
  - Định tuyến: State-driven trong `App.tsx` (cho màn hình nội bộ) + URL path (`/shop`, `/shop/...`) cho Storefront công khai.
- **Backend & Database**: Supabase (PostgreSQL 17), Supabase Edge Functions (Deno / `@supabase/server`), RLS Policies, PL/pgSQL Stored Procedures (RPCs).
  - Vị trí: `supabase/migrations/`, `supabase/functions/`, `supabase/tests/`.
- **Nguyên tắc cốt lõi (Invariants)**:
  - **Single Source of Truth**: Bất biến kinh doanh (Business Invariants) thực thi ở tầng Database & Edge Functions. Trình duyệt không bao giờ ghi đè trực tiếp các bảng nhạy cảm (orders, payments, balances, ledger, audit).
  - **Append-only & Tamper-proof**: Sổ kho (`inventory_ledger`) và Nhật ký sự kiện (`audit_events`) được bảo vệ bằng trigger cấp database chống hoàn toàn mọi lệnh `UPDATE`/`DELETE`.
  - **Concurrency-safe & Deadlock-free**: Mọi thao tác trừ tồn/giữ tồn đều dùng `SELECT ... FOR UPDATE` theo thứ tự variant xác định (deterministic ordering).
  - **Idempotency**: Mọi thao tác nhạy cảm (tạo đơn, thanh toán, nhập kho, batch) đều dùng Idempotency Key kèm advisory locks.

---

## 2. LƯỢC ĐỒ CƠ SỞ DỮ LIỆU (DATABASE SCHEMA)

### Bảng cấu trúc cửa hàng & thành viên:
1. **`stores`**: Cửa hàng (`id` uuid PK, `code` text unique, `name` text, `is_active` bool, `storefront_warehouse_id` kho đang phục vụ Shop online, `created_at`).
2. **`warehouses`**: Kho hàng thuộc cửa hàng (`id` uuid PK, `store_id` FK, `code` text, `name` text, `is_active` bool, unique composite `(id, store_id)` và `(store_id, code)`).
3. **`store_memberships`**: Phân quyền thành viên theo cửa hàng (`store_id` FK, `user_id` FK, `role` text, `permissions` text[], `is_active` bool, PK `(store_id, user_id)`).
   - Roles: `owner`, `manager`, `cashier`, `stock_clerk`, `accountant`.
   - 13 Permission keys: `sales.create`, `orders.read`, `orders.manage`, `payments.read`, `payments.manage`, `customers.read`, `customers.manage`, `products.read`, `products.manage`, `inventory.read`, `inventory.manage`, `reports.read`, `members.manage`.
   - *Quy tắc 4 nơi đồng bộ quyền*: `web/src/lib/permissions.ts`, `role_permission_preset` (SQL), `manage-members/index.ts`, `scripts/create-admin.mjs`.

### Bảng danh mục sản phẩm (Global - không gắn `store_id`):
4. **`products`**: Sản phẩm dùng chung (`id` uuid PK, `name`, `description`, `image_path`, `category`, `brand`, `is_active`).
5. **`product_variants`**: SKU biến thể (`id` uuid PK, `product_id` FK, `sku` text unique, `variant_name`, `unit_price` numeric, `unit`, `is_active`).

### Bảng giao dịch, tồn kho & khách hàng:
6. **`customers`**: Khách hàng gắn với cửa hàng (`id` uuid PK, `store_id` FK, `name`, `phone`, `email`, `notes`, `shipping_address`).
7. **`inventory_balances`**: Số dư tồn kho (`warehouse_id` FK, `variant_id` FK, `on_hand` bigint, `reserved` bigint, PK `(warehouse_id, variant_id)`).
   - Ràng buộc: `on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand`. Tồn khả dụng = `on_hand - reserved`.
8. **`sales_orders`**: Đơn hàng bán (`id` uuid PK, `order_number` text unique, `store_id`, `warehouse_id`, `customer_id`, `created_by` FK auth.users, `sales_channel` ('pos'|'shop'), `status` ('draft'|'pending_confirmation'|'confirmed'|'fulfilled'|'cancelled'), `subtotal`, `discount_amount`, `tax_amount`, `total_amount`, `idempotency_key`, `idempotency_payload`).
9. **`sales_order_items`**: Chi tiết sản phẩm trong đơn (`id` uuid PK, `order_id` FK, `variant_id` FK, `quantity` bigint > 0, `unit_price`, `line_total` generated always).
10. **`inventory_reservations`**: Bản ghi giữ tồn kho cho đơn (`id` uuid PK, `order_id` FK, `order_item_id` FK unique, `warehouse_id`, `variant_id`, `quantity`, `status` ('active'|'released'|'consumed')).
11. **`inventory_ledger`**: Sổ biến động kho bất biến (Append-only) (`id` uuid PK, `warehouse_id`, `variant_id`, `event_type` ('opening_balance'|'receipt'|'sale'|'return'|'adjustment'|'transfer_in'|'transfer_out'), `quantity_delta`, `reference_type`, `reference_id`, `idempotency_key` unique, `metadata` jsonb gồm note, actor_id, store_id).
12. **`payments`**: Thanh toán đơn hàng (`id` uuid PK, `order_id` FK, `provider` ('manual'), `amount`, `status` ('succeeded'), `payment_method` ('cash'|'bank_transfer'), `received_by` FK auth.users, `idempotency_key` unique).
13. **`payment_webhook_events`**: Bảng hứng webhook cổng thanh toán (dự phòng).
14. **`audit_events`**: Nhật ký sự kiện kiểm toán thống nhất (Append-only) (`id` uuid PK, `store_id`, `entity_type` ('order'|'inventory'|'membership'|'payment'|'product'), `entity_id`, `action`, `actor_id`, `source` ('pos'|'shop'|'inventory'|'members'|'system'), `state_before` jsonb, `state_after` jsonb, `reason`, `reference_type`, `reference_id`, `metadata` jsonb, `created_at`).

---

## 3. VÒNG ĐỜI ĐƠN HÀNG & CƠ CHẾ KHO (ORDER & INVENTORY LIFECYCLE)

### Luồng đơn tại quầy (POS):
```
Draft -> Confirmed (create_and_reserve_order: Giữ tồn kho reserved tăng)
      -> Fulfilled (complete_sales_order: Giảm on_hand & reserved, ghi inventory_ledger 'sale', đổi reservation -> consumed)
      OR
      -> Cancelled (cancel_sales_order: Nhả reservation -> released, giảm reserved)
```

### Luồng đơn trực tuyến (Online Storefront `/shop`):
```
Duyệt catalog không cần đăng nhập -> Tạo giỏ -> Đăng nhập tài khoản
-> Gửi đơn (create_storefront_order_for_user: channel 'shop', status 'pending_confirmation', giữ tồn kho)
-> Cửa hàng duyệt đơn (confirm_storefront_order: role owner/manager/cashier -> status 'confirmed')
-> Hoàn tất xuất kho (complete_sales_order) hoặc Hủy nhả tồn (cancel_sales_order)
```

---

## 4. CHI TIẾT CÁC THỦ TỤC POSTGRESQL (RPCS)

### Nhóm Bán hàng & Đơn hàng:
- `create_and_reserve_order(...)`: Tạo đơn + các dòng chi tiết + giữ tồn kho + ghi nhận thanh toán ban đầu (nếu có) trong 1 transaction an toàn lặp.
- `create_storefront_order(...)` & `create_storefront_order_for_user(...)`: Tạo đơn từ storefront công khai, liên kết tài khoản mua hàng, đặt trạng thái `pending_confirmation`.
- `confirm_storefront_order(p_store_id, p_order_id, p_actor_id)`: Xác nhận đơn online đang chờ duyệt.
- `complete_sales_order(p_store_id, p_order_id, p_actor_id)`: Hoàn tất đơn hàng, trừ tồn kho vật lý và ghi sổ kho.
- `cancel_sales_order(p_store_id, p_order_id, p_actor_id)` & `cancel_order_release_stock(p_order_id)`: Hủy đơn và giải phóng tồn đang giữ.

### Nhóm Quản lý Kho & Thanh toán:
- `record_inventory_movement(...)`: Nhập kho (`receipt`) hoặc Điều chỉnh (`adjustment`) có bắt buộc lý do (1-500 ký tự) và idempotency key.
- `record_order_payment(...)`: Ghi nhận thanh toán bổ sung cho đơn hàng confirmed/fulfilled, chặn thu vượt tổng giá trị đơn.

### Nhóm Danh mục & Phân quyền:
- `create_catalog_item(...)` & `add_product_variant(...)`: Tạo sản phẩm/biến thể nguyên tử (yêu cầu `products.manage`).
- `set_store_membership(...)`: Thêm/sửa quyền thành viên, ngăn chặn xóa owner cuối cùng của cửa hàng (dùng advisory lock).
- `create_store_with_warehouse(...)`: Owner tạo cửa hàng, kho chính và membership owner trong cùng transaction.
- `set_storefront_location(...)`: Owner chọn cửa hàng/kho hoạt động duy nhất phục vụ Shop công khai; thay đổi được ghi vào audit log.

### Nhóm Báo cáo & Trí tuệ nhân tạo (Intelligence Engine):
- `get_store_report(p_store_id, p_from, p_until)`: Doanh số, số đơn, đã thu, chưa thu, số mặt hàng tồn thấp ($\le 3$).
- `get_store_recommendations(p_store_id, p_limit)`: Gợi ý mặt hàng bán chạy nhất trong 90 ngày còn tồn.
- AI tool `get_paid_order_products`: Liệt kê mặt hàng thuộc đơn có khoản thu thành công; thanh toán chỉ gắn với đơn hàng, không phân bổ riêng theo sản phẩm.
- `get_audit_events(...)`: Truy vấn nhật ký sự kiện kiểm toán kèm email người thực hiện và diff snapshot.
- `get_inventory_as_of(p_store_id, p_warehouse_id, p_as_of)`: **Time Machine** phục dựng chính xác số tồn và giá trị kho tại thời điểm quá khứ.
- `explain_inventory_genealogy(p_store_id, p_warehouse_id, p_variant_id)`: **Data Genealogy** bóc tách căn nguyên số liệu tồn (nhập, xuất, kiểm kê, giữ chỗ).
- `detect_inventory_anomalies(p_store_id, p_warehouse_id)`: **Inventory Detective** phát hiện zombie reservations, rủi ro thất thoát kiểm kê, nguy cơ đứt hàng khẩn, lệch sổ kho.
- `simulate_inventory_scenario(...)`: **Scenario Simulator** mô phỏng What-If (tăng trưởng nhu cầu, nhà cung cấp trễ hạn) dự báo thời điểm đứt hàng và doanh thu tổn thất.
- `get_business_copilot_insights(...)`: **Business Copilot** tạo đề xuất đặt hàng an toàn (reorder), phát hiện hàng đọng vốn $>60$ ngày (dead stock), cảnh báo công nợ rò rỉ.
- `firewall_release_zombie_reservations(...)`: **Inventory Firewall** 1-click giải phóng an toàn tồn kho bị giam giữ bởi đơn zombie.

---

## 5. SUPABASE EDGE FUNCTIONS

| Function | Auth Mode | Vai trò chính |
|---|---|---|
| `create-order` | `auth: "user"` | Kiểm tra quyền `sales.create`, xác thực payload giỏ hàng, gọi `create_and_reserve_order`. |
| `manage-operations` | `auth: "user"` | Thực thi 6 actions: `inventory_movement`, `inventory_movement_batch` (tối đa 200 dòng, chạy song song 10 dòng/lần), `record_payment`, `confirm_order`, `complete_order`, `cancel_order`. |
| `manage-members` | `auth: "user"` | Owner quản lý thành viên: `list` (kết hợp `auth.admin.listUsers`), `set` (tìm user qua email/phone và gọi `set_store_membership`). |
| `ai-assistant` | `auth: "user"` | Chế độ Gemini phía server chỉ đọc doanh số, tồn kho và đơn hàng; giữ `thoughtSignature` giữa các lượt gọi tool. Các model Hugging Face ONNX Q4 chạy cục bộ trong Web Worker bằng Transformers.js, không truy cập dữ liệu cửa hàng. |
| `storefront` | `auth: "none"` (`verify_jwt = false`) | Công khai: `catalog` (lấy danh mục + ảnh + tồn khả dụng tại cửa hàng/kho được owner cấu hình). Private: `checkout` (đọc Bearer token thủ công và gọi `create_storefront_order_for_user`). |

---

## 6. KIẾN TRÚC FRONTEND (WEB)

- **Layout & Điều hướng**:
  - `Sidebar.tsx`: Render động danh sách màn hình theo quyền hạn thực tế.
  - `TopBar.tsx`: Chuyển đổi Store/Warehouse, hiển thị tiêu đề màn hình, email người dùng.
  - `App.tsx`: Quản lý phiên đăng nhập (`useAuth`), quyền cửa hàng (`useStoreAccess`), nạp dữ liệu trung tâm (`useStoreData`) và render view.
- **Danh sách màn hình (Screens)**:
  1. `pos` ([PosView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/PosView.tsx)): Bán tại quầy, giỏ hàng, gợi ý bán chạy, thanh toán ban đầu.
  2. `orders` ([OrdersView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/OrdersView.tsx)): Danh sách 250 đơn, duyệt đơn online, thu tiền nhiều lần, hoàn tất/hủy.
  3. `products` ([ProductsView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/ProductsView.tsx)): Quản lý sản phẩm, biến thể, giá bán, tải ảnh sản phẩm.
  4. `inventory` ([InventoryView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/InventoryView.tsx)): Nhập/điều chỉnh đơn lẻ, nhập hàng loạt CSV/bảng nhanh (200 dòng), xem sổ kho.
  5. `customers` ([CustomersView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/CustomersView.tsx)): Danh sách khách hàng và lịch sử mua.
  6. `reports` ([ReportsView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/ReportsView.tsx)): Báo cáo doanh số, số đơn, công nợ theo ngày.
  7. `intelligence` ([IntelligenceView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/IntelligenceView.tsx)): 4 tab: Business Copilot & Detective, Time Machine & Data Genealogy, Scenario Simulator, Inventory Firewall.
  8. `audit` ([AuditTrailView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/AuditTrailView.tsx)): Xem nhật ký sự kiện kiểm toán, bộ lọc đa năng, diff trạng thái Trước $\rightarrow$ Sau.
  9. `access` ([AccessView.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/views/AccessView.tsx)): Phân quyền thành viên (owner only).
  10. `shop` ([StorefrontPage.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/storefront/StorefrontPage.tsx)): Cửa hàng trực tuyến công khai.
  11. `profile` ([ProfilePage.tsx](file:///c:/Users/Duc/he-thong-ban-hang/web/src/components/auth/ProfilePage.tsx)): Đổi thông tin tài khoản, mật khẩu, xem lịch sử đơn mua cá nhân.

---

## 7. QUY CHUẨN KIỂM THỬ & LỆNH THƯỜNG DÙNG

- **Kiểm thử Typescript & Vite**: `pnpm build` (Chạy tại repo root: `tsc -b && vite build`).
- **Kiểm tra Lint**: `pnpm lint` (Oxlint trong `web/`).
- **Kiểm thử Database**: `supabase test db --local supabase/tests/sales_mvp.sql` (Khai báo `plan(48)` kiểm thử toàn bộ RPCs bán hàng, kho, phân quyền, audit và engine phân tích).
- **Quy tắc quan trọng**:
  - Không sửa các file migration cũ đã áp dụng lên production; luôn tạo migration mới có timestamp: `supabase migration new <name>`.
  - Cập nhật thủ công `web/src/lib/database.types.ts` và `web/src/lib/types.ts` khi bổ sung RPC hoặc bảng.
  - Cập nhật tài liệu tiếng Việt (`web/README.md`, `PROGRESS.md`, `ARCHITECTURE.md`) khi thay đổi hành vi hệ thống.
- Xem mô hình Use Case trong `USE_CASES.md`.

## Đồng bộ và kiểm tra giao dịch

- Khi tải lại quyền, ứng dụng giữ cửa hàng và kho còn hợp lệ. Nếu chuyển địa điểm, giỏ POS cũ được đặt lại.
- Các thẻ cùng nguồn dùng BroadcastChannel theo cửa hàng để báo thay đổi. Mỗi thẻ tải lại dữ liệu theo quyền riêng. Hai bộ đếm cùng báo đang cập nhật trong lúc truy vấn.
- Nhật ký tìm cả order_number trong dữ liệu trước, sau và metadata của tối đa 150 sự kiện đã tải.
- Shop dùng chung quy tắc kiểm tra số điện thoại giữa trình duyệt và Edge Function. Kiểm tra định dạng không xác minh chủ thuê bao.
- Với câu hỏi số dư hiện tại có một SKU rõ ràng và quyền xem tồn, ai-assistant đọc số dư kho bằng phiên có RLS. Các câu hỏi khác dùng mô hình. Nếu mô hình trả rỗng, hàm thử thêm một lượt không gọi công cụ.
