# BÁO CÁO KHẢO SÁT, PHÂN TÍCH, THIẾT KẾ VÀ CÔNG NGHỆ HỆ THỐNG BÁN HÀNG

Tài liệu này tổng hợp kết quả khảo sát các hệ thống bán hàng tương tự trên thị trường, phân tích yêu cầu và tính năng của hệ thống hiện tại, kiến trúc thiết kế, công nghệ sử dụng, đồng thời **nhấn mạnh các điểm nổi bật đã triển khai thành công** trong mã nguồn.

---

## 1. KHẢO SÁT HỆ THỐNG TƯƠNG TỰ

Trên thị trường Việt Nam và quốc tế, các phần mềm quản lý bán hàng (POS & Omnichannel Retail) phổ biến gồm **KiotViet**, **Sapo**, **Haravan** và **Odoo POS**.

| Tiêu chí so sánh | KiotViet / Sapo | Haravan | Odoo POS | Hệ thống của dự án |
|---|---|---|---|---|
| **Mô hình bán hàng** | POS tại quầy + Web/Sàn TMĐT | Tập trung Omnichannel & Social | POS tích hợp ERP toàn diện | **POS tại quầy + Online Storefront (`/shop`)** |
| **Quản lý tồn kho** | Tồn kho thực tế, cảnh báo cơ bản | Đồng bộ đa kênh | Kho kép (Double-entry) | **Tồn khả dụng (`on_hand - reserved`) + Sổ kho bất biến (Append-only)** |
| **Xử lý đồng thời (Concurrency)** | Xử lý ở tầng ứng dụng | Xử lý ở tầng ứng dụng | Khóa bản ghi ORM | **Khóa hàng `SELECT ... FOR UPDATE` theo thứ tự xác định + Idempotency Key** |
| **Kiểm toán & Truy vết (Audit)** | Lịch sử thao tác cơ bản | Log hoạt động | Chatter / Audit log | **Unified Audit Trail bất biến (Trigger chặn `UPDATE`/`DELETE`) + Diff Trước/Sau** |
| **Trí tuệ vận hành (Intelligence)** | Báo cáo doanh thu, tồn kho tĩnh | Báo cáo bán hàng | Báo cáo BI nâng cao | **6 phân hệ chuyên sâu: Time Machine, Data Genealogy, Copilot, Detective, Simulator, Firewall** |
| **Chi phí & Khả năng tùy biến** | SaaS đóng, phí theo tháng | SaaS đóng, phí theo tháng | Mã nguồn mở, nặng về hạ tầng | **Serverless hiện đại (React 19 + Supabase), kiểm soát hoàn toàn dữ liệu & logic** |

> [!TIP]
> **Nhận xét từ khảo sát:** Các hệ thống SaaS phổ thông giải quyết tốt bài toán bán hàng cơ bản nhưng thường yếu ở khả năng **giải trình căn nguyên số liệu (Data Genealogy)**, **phục dựng lịch sử tồn kho tại thời điểm bất kỳ (Time Machine)** và **mô phỏng kịch bản rủi ro (What-If Simulator)**. Đây chính là khoảng trống mà hệ thống của dự án đã tập trung giải quyết triệt để.

---

## 2. PHÂN TÍCH YÊU CẦU & TÍNH NĂNG ĐÃ ĐẠT ĐƯỢC

### 2.1. Vai trò người dùng (RBAC)
Hệ thống phân tách chặt chẽ 5 vai trò nội bộ theo từng cửa hàng (`store_memberships`) cùng 13 quyền chi tiết (`permissions`) và 1 nhóm khách mua trực tuyến:

1. **Chủ cửa hàng (`owner`)**: Toàn quyền vận hành cửa hàng, quản lý thành viên & phân quyền (được bảo vệ không thể xóa `owner` cuối cùng).
2. **Quản lý (`manager`)**: Điều hành bán hàng, danh mục sản phẩm/SKU, nhập/điều chỉnh kho, khách hàng và xem báo cáo.
3. **Thu ngân (`cashier`)**: Bán hàng tại quầy (POS), duyệt/hủy đơn online, thu tiền nhiều lần, quản lý khách hàng.
4. **Nhân viên kho (`stock_clerk`)**: Nhập kho, điều chỉnh tồn có lý do, nhập hàng loạt qua CSV (tối đa 200 dòng), theo dõi sổ biến động kho.
5. **Kế toán (`accountant`)**: Xem báo cáo doanh số, công nợ, đơn hàng, khoản thanh toán và sổ biến động kho.
6. **Khách mua trực tuyến**: Duyệt danh mục công khai và tạo giỏ hàng tại `/shop` không cần đăng nhập; đăng nhập để đặt hàng và theo dõi trạng thái trong mục **Đơn mua**.

### 2.2. Các phân hệ tính năng cốt lõi (Đã triển khai)
- **Bán hàng tại quầy (POS)**: Tìm kiếm nhanh theo tên/SKU/biến thể, gợi ý sản phẩm bán chạy trong 90 ngày, tạo giỏ hàng, chọn khách hàng, ghi nhận thanh toán ban đầu, xuất đơn xác nhận ngay và giữ/trừ tồn nguyên tử.
- **Cửa hàng trực tuyến (`/shop`)**: Danh mục công khai kèm ảnh, tìm kiếm, giỏ hàng; đặt hàng tạo đơn `pending_confirmation` và giữ tồn kho; cửa hàng duyệt (`confirmed`) hoặc hủy (`cancelled` để nhả tồn).
- **Quản lý đơn hàng**: Hỗ trợ đầy đủ vòng đời `draft` → `pending_confirmation` → `confirmed` → `fulfilled` / `cancelled`; hỗ trợ thu tiền nhiều đợt (`cash` / `bank_transfer`), chặn thu vượt tổng tiền đơn.
- **Danh mục & SKU**: Quản lý sản phẩm, biến thể SKU, giá bán, trạng thái kinh doanh, tải ảnh lên Storage.
- **Quản lý kho**: Nhập kho (`receipt`), điều chỉnh (`adjustment`) bắt buộc ghi lý do (1–500 ký tự), nhập lô CSV tối đa 200 dòng (xử lý song song 10 dòng/lần), theo dõi sổ kho bất biến.
- **Báo cáo & Khách hàng**: Thống kê doanh số, số đơn, đã thu/còn phải thu, cảnh báo mặt hàng tồn thấp ($\le 3$); lưu trữ hồ sơ và lịch sử mua của khách hàng.

---

## 3. ĐIỂM NỔI BẬT LÀM ĐƯỢC (HIGHLIGHTS)

Đây là những giá trị kỹ thuật và nghiệp vụ vượt trội giúp hệ thống đạt độ tin cậy cao tương đương các hệ thống tài chính/ERP:

### 3.1. Bộ 6 phân hệ Trí tuệ Vận hành & Kiểm toán (Intelligence & Audit Engine)
Thay vì chỉ hiển thị bảng số liệu tĩnh, hệ thống tích hợp 6 công cụ phân tích chuyên sâu trực tiếp từ tầng Database RPC:
1. **Unified Audit Trail (Nhật ký sự kiện thống nhất)**: Ghi nhận bất biến mọi hành động (tạo/duyệt/hủy đơn, thay đổi kho, phân quyền) kèm người thực hiện, nguồn thao tác (`pos`/`shop`/`inventory`/`members`), lý do và **ảnh chụp trạng thái Trước → Sau (State Diff)**.
2. **Time Machine (Du hành thời gian)**: Tua ngược sổ kho bất biến (`get_inventory_as_of`) để phục dựng chính xác số lượng và giá trị tồn kho tại bất kỳ mốc thời gian quá khứ nào (hỗ trợ mốc nhanh 24h, 7 ngày, 30 ngày).
3. **Data Genealogy (Phả hệ dữ liệu - Why?)**: Giải trình căn nguyên số liệu tồn kho của từng SKU (`explain_inventory_genealogy`) bằng cách bóc tách từ nhập NCC, xuất bán, kiểm kê điều chỉnh đến đang giữ chỗ, kèm timeline 30 giao dịch gần nhất.
4. **Business Copilot**: Tự động đề xuất đặt hàng an toàn (reorder) dựa trên vận tốc bán hàng thực tế, phát hiện hàng đọng vốn $>60$ ngày (dead stock) và cảnh báo công nợ rò rỉ.
5. **Inventory Detective**: Tự động quét và cảnh báo các rủi ro ngầm như **Zombie Reservations** (đơn giữ tồn quá hạn), nguy cơ đứt hàng khẩn cấp ($<3$ ngày tồn), và dấu hiệu thất thoát kiểm kê.
6. **Scenario Simulator & Inventory Firewall**:
   - **Simulator**: Mô phỏng kịch bản *What-If* (tăng trưởng nhu cầu đợt sale, nhà cung cấp giao trễ) để dự báo ngày đứt hàng và doanh thu có nguy cơ mất mát mà **không làm biến đổi dữ liệu thật**.
   - **Firewall**: Cho phép **1-click giải phóng an toàn** tồn kho bị giam bởi đơn zombie (`firewall_release_zombie_reservations`), đi kèm cơ chế chống tồn âm và kiểm toán tính toàn vẹn sổ kho.

### 3.2. Bảo toàn dữ liệu & An toàn giao dịch tuyệt đối (Database Invariants)
- **Single Source of Truth**: Trình duyệt không bao giờ ghi trực tiếp vào các bảng nhạy cảm (`sales_orders`, `payments`, `inventory_balances`, `inventory_ledger`, `audit_events`). Mọi ghi nhận đều đi qua **Edge Functions** → **PostgreSQL RPCs**.
- **Append-only & Tamper-proof**: Bảng `inventory_ledger` và `audit_events` được khóa cứng bằng **Trigger cấp Database**, từ chối mọi lệnh `UPDATE` và `DELETE`.
- **Concurrency-safe & Deadlock-free**: Mọi thao tác giữ tồn/trừ tồn đều dùng `SELECT ... FOR UPDATE` theo thứ tự `variant_id` xác định, loại bỏ hoàn toàn lỗi race condition và deadlock khi nhiều thu ngân/khách online đặt cùng một sản phẩm.
- **Idempotency**: Mọi thao tác tạo đơn, thanh toán, nhập kho đều gắn `idempotency_key` kèm advisory lock, đảm bảo không bao giờ tạo trùng đơn hay trừ tiền/trừ kho 2 lần khi mạng chập chờn.

---

## 4. THIẾT KẾ KIẾN TRÚC HỆ THỐNG

### 4.1. Kiến trúc tổng thể 3 tầng

```mermaid
flowchart LR
  subgraph Client["Frontend (React 19 + Vite)"]
    POS["POS & Quản trị (State-driven)"]
    SHOP["Online Storefront (/shop)"]
    TQ["TanStack Query v5"]
  end

  subgraph Edge["Supabase Edge Functions (Deno)"]
    EF1["create-order"]
    EF2["manage-operations"]
    EF3["manage-members"]
    EF4["storefront"]
  end

  subgraph DB["Supabase PostgreSQL 17"]
    RLS["RLS Policies"]
    RPC["Transactional RPCs (PL/pgSQL)"]
    LEDGER["Append-only Ledger & Audit"]
  end

  POS --> TQ
  SHOP --> TQ
  TQ -- "Đọc dữ liệu" --> RLS
  TQ -- "Ghi nhạy cảm" --> Edge
  Edge -- "Xác thực quyền & gọi" --> RPC
  RPC --> LEDGER
```

### 4.2. Vòng đời đơn hàng & Cơ chế giữ tồn kho
- **Đơn tại quầy (POS)**: `Draft` → `Confirmed` (giữ tồn `reserved` tăng) → `Fulfilled` (trừ `on_hand` & `reserved`, ghi `inventory_ledger` loại `sale`, chuyển reservation thành `consumed`) hoặc `Cancelled` (nhả `reserved`).
- **Đơn trực tuyến (`/shop`)**: `Pending Confirmation` (giữ tồn `reserved`) → Cửa hàng duyệt thành `Confirmed` → `Fulfilled` hoặc `Cancelled`.

---

## 5. CÔNG NGHỆ SỬ DỤNG

| Thành phần | Công nghệ / Thư viện | Vai trò trong hệ thống |
|---|---|---|
| **Frontend** | React 19, TypeScript, Vite | Giao diện SPA tốc độ cao, kiểm soát kiểu dữ liệu chặt chẽ (`tsc -b`). |
| **State & Data Fetching** | TanStack Query v5, React Hook Form | Quản lý cache, tự động invalidate dữ liệu sau giao dịch, xử lý form. |
| **UI & Icons** | Lucide React, CSS tùy biến | Giao diện trực quan, tương thích đa màn hình quản trị và storefront. |
| **Backend Serverless** | Supabase Edge Functions (Deno) | Xác thực JWT/RBAC, validate payload, điều phối batch và gọi RPC. |
| **Database & Logic** | Supabase PostgreSQL 17, PL/pgSQL | Lưu trữ quan hệ, RLS bảo mật cấp dòng, Stored Procedures nguyên tử. |
| **Chất lượng mã nguồn** | Oxlint, Deno Check, pgTAP | Kiểm thử logic nghiệp vụ DB bằng bộ test `sales_mvp.sql` (`plan(47)`). |
