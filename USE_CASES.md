# USE CASE MODEL (MÔ HÌNH TRƯỜNG HỢP SỬ DỤNG)
> **Phiên bản**: 2.0
> **Chuẩn mô hình**: UML 2.5 / Mermaid `usecase-beta`
> **Phạm vi**: Toàn bộ hệ thống bán hàng POS, Cửa hàng trực tuyến `/shop`, Quản lý kho, Quản trị RBAC và Phân hệ Trí tuệ vận hành (Intelligence Engine).

---

## 1. GIẢI PHÁP 1: PHÂN TÁCH THEO PHÂN HỆ NGHIỆP VỤ (KHUYẾN NGHỊ CHO BÁO CÁO & ĐẶC TẢ)
*Phương pháp chuẩn công nghiệp (IEEE / RUP): Chia nhỏ thành các sơ đồ chuyên biệt giúp triệt tiêu hoàn toàn hiện tượng dây chằng chịt, dễ bảo trì và đọc rõ ràng trên mọi màn hình/tài liệu in ấn.*

### 1.1. Sơ đồ 1: Bán hàng đa kênh (POS & Online Storefront)
*Tập trung vào trải nghiệm mua sắm trực tuyến của Khách hàng và quy trình bán hàng/thu ngân tại quầy.*

```mermaid
usecase-beta
actor Customer("Khách mua trực tuyến")
actor Cashier("Thu ngân")
actor Manager("Quản lý")

systemBoundary "Cửa hàng trực tuyến (/shop)"
  BrowseCatalog("Duyệt danh mục")
  CreateCart("Tạo giỏ hàng")
  PlaceOnlineOrder("Đặt hàng trực tuyến")
  ViewOrderHistory("Xem lịch sử đơn hàng")
end

systemBoundary "Bán hàng tại quầy (POS)"
  CreatePOSOrder("Tạo đơn tại quầy (POS)")
  RecordPayment("Ghi nhận thanh toán")
  CompleteOrder("Hoàn tất / Xuất kho")
  CancelOrder("Hủy đơn / Nhả tồn")
  ManageCustomers("Quản lý khách hàng")
  ConfirmOrder("Duyệt đơn online")
end

Customer --> BrowseCatalog
Customer --> CreateCart
Customer --> PlaceOnlineOrder
Customer --> ViewOrderHistory

Cashier --> CreatePOSOrder
Cashier --> RecordPayment
Cashier --> CompleteOrder
Cashier --> CancelOrder
Cashier --> ManageCustomers

Manager --> CreatePOSOrder
Manager --> RecordPayment
Manager --> CompleteOrder
Manager --> CancelOrder
Manager --> ManageCustomers
Manager --> ConfirmOrder
```

---

### 1.2. Sơ đồ 2: Vận hành kho, Danh mục & Quản trị (Back-office & Finance)
*Tập trung vào luồng nhập/điều chỉnh tồn kho của Thủ kho, đối soát của Kế toán, và quản lý nhân viên của Chủ cửa hàng.*

```mermaid
usecase-beta
actor Clerk("Nhân viên kho")
actor Accountant("Kế toán")
actor Manager("Quản lý")
actor Owner("Chủ cửa hàng")

systemBoundary "Quản lý kho hàng"
  InventoryReceipt("Nhập kho (Receipt)")
  InventoryAdjust("Điều chỉnh tồn kho")
  BatchImportCSV("Nhập hàng loạt qua CSV")
  ViewLedger("Xem sổ biến động kho")
end

systemBoundary "Danh mục & Báo cáo"
  ManageProducts("Quản lý sản phẩm & SKU")
  ViewReports("Xem báo cáo doanh số")
end

systemBoundary "Quản trị & Phân quyền"
  ManageMembers("Quản lý thành viên & vai trò")
end

Clerk --> InventoryReceipt
Clerk --> InventoryAdjust
Clerk --> BatchImportCSV
Clerk --> ViewLedger

Accountant --> ViewReports
Accountant --> ViewLedger

Manager --> InventoryReceipt
Manager --> InventoryAdjust
Manager --> BatchImportCSV
Manager --> ViewLedger
Manager --> ManageProducts
Manager --> ViewReports

Owner --> InventoryReceipt
Owner --> InventoryAdjust
Owner --> BatchImportCSV
Owner --> ViewLedger
Owner --> ManageProducts
Owner --> ViewReports
Owner --> ManageMembers
```

---

### 1.3. Sơ đồ 3: Phân hệ Trí tuệ vận hành & Kiểm toán (Intelligence & Audit Engine)
*Tập trung vào 6 công cụ phân tích dữ liệu chuyên sâu và cơ chế giám sát tự động của phần máy chủ (Supabase).*

```mermaid
usecase-beta
actor Owner("Chủ cửa hàng / Quản lý")
actor System("Hệ thống (Supabase)")

systemBoundary "Intelligence Engine"
  TimeMachine("Time Machine (tồn quá khứ)")
  DataGenealogy("Data Genealogy (truy xuất nguồn gốc)")
  BusinessCopilot("Business Copilot (đề xuất kinh doanh)")
  InventoryDetective("Inventory Detective (phát hiện bất thường)")
  ScenarioSimulator("Scenario Simulator (mô phỏng What-If)")
  InventoryFirewall("Inventory Firewall (chống giam tồn)")
end

systemBoundary "Kiểm toán & Truy vết"
  ViewAuditTrail("Xem nhật ký kiểm toán (Audit Trail)")
  AutoAuditLogging("Tự động ghi nhật ký sự kiện")
end

Owner --> TimeMachine
Owner --> DataGenealogy
Owner --> BusinessCopilot
Owner --> InventoryDetective
Owner --> ScenarioSimulator
Owner --> InventoryFirewall
Owner --> ViewAuditTrail

System --> InventoryFirewall
System --> AutoAuditLogging
System --> DataGenealogy
```

---

## 2. GIẢI PHÁP 2: BIỂU ĐỒ TỔNG THỂ TINH GỌN (OPTIMIZED MASTER USE CASE DIAGRAM)
*Nếu cần **1 sơ đồ duy nhất** để trình bày toàn cảnh kiến trúc mức cao (High-Level Architecture), các hành động chi tiết được quy hoạch thành các **Core Use Cases** cốt lõi. Cách này giảm hơn 70% số lượng đường nối đan chéo, giữ tỷ lệ khung hình cân đối và loại bỏ hoàn toàn hiện tượng mạng nhện.*

```mermaid
usecase-beta
actor Customer("Khách mua trực tuyến")
actor Cashier("Thu ngân")
actor Clerk("Nhân viên kho")
actor Accountant("Kế toán")
actor Manager("Quản lý")
actor Owner("Chủ cửa hàng")
actor System("Hệ thống (Supabase)")

systemBoundary "Bán hàng đa kênh"
  OnlineShopping("Mua sắm trực tuyến (/shop)")
  POSCheckout("Bán hàng tại quầy (POS)")
  OrderFulfillment("Xử lý & Hoàn tất đơn hàng")
end

systemBoundary "Vận hành kho & Sản phẩm"
  StockOperations("Nhập / Điều chỉnh / Sổ kho")
  CatalogManagement("Quản lý danh mục & SKU")
end

systemBoundary "Quản trị & Đối soát"
  FinancialReporting("Báo cáo tài chính & Đối soát")
  StoreAdministration("Quản trị cửa hàng & Thành viên")
end

systemBoundary "Trí tuệ nhân tạo & Giám sát"
  IntelligenceInsights("Phân tích Copilot & Detective")
  AutomatedGuards("Tự động bảo vệ tồn & Audit Log")
end

Customer --> OnlineShopping

Cashier --> POSCheckout
Cashier --> OrderFulfillment

Clerk --> StockOperations

Accountant --> FinancialReporting

Manager --> POSCheckout
Manager --> OrderFulfillment
Manager --> StockOperations
Manager --> CatalogManagement
Manager --> FinancialReporting
Manager --> IntelligenceInsights

Owner --> StoreAdministration
Owner --> FinancialReporting
Owner --> IntelligenceInsights
Owner --> POSCheckout
Owner --> OrderFulfillment
Owner --> StockOperations
Owner --> CatalogManagement

System --> AutomatedGuards
```

---

## 3. MA TRẬN PHÂN QUYỀN VAI TRÒ & USE CASE (TRACEABILITY MATRIX)

| Use Case | Customer | Cashier | Clerk | Accountant | Manager | Owner | System |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Duyệt & Đặt hàng online** | **X** | - | - | - | - | - | - |
| **Bán hàng tại quầy (POS)** | - | **X** | - | - | **X** | **X** | - |
| **Ghi nhận thanh toán** | - | **X** | - | **X** *(API)* | **X** | **X** | - |
| **Duyệt / Hoàn tất / Hủy đơn** | - | **X** | - | - | **X** | **X** | - |
| **Nhập kho / Điều chỉnh / CSV** | - | - | **X** | - | **X** | **X** | - |
| **Xem sổ biến động kho (Ledger)** | - | - | **X** | **X** | **X** | **X** | - |
| **Quản lý sản phẩm & SKU** | - | - | - | - | **X** | **X** | - |
| **Xem báo cáo doanh số** | - | - | - | **X** | **X** | **X** | - |
| **Quản lý thành viên & vai trò** | - | - | - | - | - | **X** | - |
| **Phân hệ Trí tuệ (Copilot/Detective)** | - | - | - | - | **X** | **X** | - |
| **Bảo vệ kho & Tự động ghi Audit** | - | - | - | - | - | - | **X** |
