## Phạm vi và nguồn


Đối chiếu mã nguồn hiện tại với `README` và `SRS`. SRS ghi rõ trạng thái bản nháp/chưa phê duyệt. Nội dung dưới đây phân biệt các luồng **đã triển khai** với các đề xuất **chưa triển khai**.

## 1. Vai trò sử dụng hệ thống

| Vai trò | Mục tiêu | Quyền/thực tế |
|---|---|---|
| **Chủ cửa hàng (owner)** | Vận hành cửa hàng, cấp quyền nhân viên | Có các quyền của quản lý, thu ngân và nhân viên kho; xem báo cáo; quản lý thành viên và vai trò của cửa hàng mình; có thể tạo thêm cửa hàng/kho chính và cấu hình địa điểm Shop online. Chủ cửa hàng đầu tiên vẫn được khởi tạo bằng tập lệnh vận hành. Đây là vai trò trong một cửa hàng, không đồng nghĩa với quản trị viên toàn hệ thống. |
| **Quản lý (manager)** | Điều hành bán hàng, danh mục và tồn kho | Bán tại quầy, xử lý đơn; quản lý sản phẩm/mã SKU (mã phân loại hàng tồn); nhập và điều chỉnh tồn; quản lý khách hàng; xem báo cáo. Không quản lý thành viên. |
| **Thu ngân (cashier)** | Bán hàng tại quầy và thu tiền | Bán tại quầy, xem đơn, ghi nhận thanh toán, hoàn tất/hủy đơn, xem/tạo/cập nhật khách hàng. Không quản lý danh mục hoặc kho. |
| **Nhân viên kho (stock clerk)** | Theo dõi và cập nhật tồn kho | Xem dữ liệu sản phẩm/tồn được cấp; ghi nhận nhập/điều chỉnh, nhập lô bằng tệp CSV; xem sổ biến động kho. Không có màn hình bán tại quầy hoặc quản lý đơn. |
| **Kế toán (accountant)** | Đối soát doanh số và thanh toán | Giao diện có báo cáo; quyền cơ sở dữ liệu cho phép đọc đơn, khoản thanh toán, khách hàng và sổ biến động kho. Hàm phía máy chủ cũng cho phép vai trò này gọi `record_payment` (ghi nhận thanh toán), nhưng giao diện không hiện màn hình đơn cho kế toán. |
| **Khách mua trực tuyến** | Duyệt sản phẩm, đặt hàng và xem tình trạng đơn | Có thể xem danh mục và tạo giỏ tại `/shop` không cần đăng nhập; gửi đơn bắt buộc đăng nhập, lưu tên/số điện thoại/địa chỉ giao hàng, tạo đơn chờ cửa hàng xác nhận. Khách xem lịch sử và trạng thái đơn trong hồ sơ tài khoản; chưa có theo dõi giao hàng. |
| **Supabase/phần máy chủ (tác nhân hệ thống)** | Xác minh quyền và bảo toàn giao dịch | Hàm biên (Edge Function), chính sách bảo mật cấp dòng (RLS) và thủ tục PostgreSQL gọi từ xa (RPC) xác thực/kiểm tra dữ liệu, giá, tính lặp an toàn, giữ tồn, thanh toán và sổ biến động kho. Đây là tác nhân kỹ thuật trong đặc tả, không phải người dùng được cấp vai trò. |

Trong mã nguồn, các vai trò và menu được kết hợp tại `App.tsx`, menu hiển thị trong `Sidebar.tsx`, còn thao tác được kiểm tra phía máy chủ ở `manage-operations/index.ts`. “Admin” (quản trị viên) chung trong SRS chỉ gần với chủ cửa hàng ở một số tác vụ; không nên xem là cùng một vai trò hệ thống.

## 2. Mô hình ca sử dụng


```mermaid
flowchart TB
  subgraph STORE[Hoạt động tại cửa hàng]
    POS[Chủ cửa hàng / Quản lý / Thu ngân<br/>Bán tại quầy và xử lý đơn]
    STOCK[Chủ cửa hàng / Quản lý / Nhân viên kho<br/>Nhập, điều chỉnh và tra cứu tồn]
    ADMIN[Chủ cửa hàng<br/>Quản lý thành viên]
    REPORT[Chủ cửa hàng / Quản lý / Kế toán<br/>Xem báo cáo]
  end

  subgraph SHOP[Cửa hàng trực tuyến]
    BUYER[Khách xem sản phẩm và tạo giỏ]
    LOGIN[Đăng nhập để đặt hàng]
    PENDING[Đơn chờ xác nhận; tồn được giữ]
    HANDLE[Chủ cửa hàng / Quản lý / Thu ngân xác nhận hoặc hủy]
    BUYER --> LOGIN --> PENDING --> HANDLE
  end
```

Cửa hàng trực tuyến tại `/shop` đọc danh mục qua hàm biên (Edge Function); gửi đơn yêu cầu phiên đăng nhập hợp lệ và tạo đơn trực tuyến gắn với tài khoản, có cơ chế chống tạo trùng khi gửi lại. Đơn được tạo ở trạng thái `pending_confirmation` (chờ xác nhận) và giữ tồn; khách xem trạng thái trong mục **Đơn mua**. Chủ cửa hàng, quản lý hoặc thu ngân có thể xác nhận hoặc hủy đơn; hủy sẽ nhả tồn. Đơn bán tại quầy tiếp tục được xác nhận ngay khi tạo. Chưa có theo dõi giao hàng, cổng thanh toán hoặc webhook (thông báo tự động từ dịch vụ ngoài khi có sự kiện), cũng như đổi trả/hoàn tiền (README ghi nhận các phạm vi này chưa triển khai).

## 3. Chức năng theo phân hệ và quyền

| Phân hệ | Chức năng thực tế / ca sử dụng | Quyền thực tế | Trạng thái |
|---|---|---|---|
| Xác thực và cửa hàng | Đăng nhập email/mật khẩu, khôi phục phiên, chọn cửa hàng/kho, tạo cửa hàng và kho chính, cấu hình địa điểm Shop online, ẩn/hiện menu theo quyền | Thành viên theo membership; chỉ owner tạo cửa hàng và đổi địa điểm Shop online; owner đầu tiên được khởi tạo bằng tập lệnh | Migration và Edge Function `storefront` đã deploy lên Cloud; giao diện owner có trong mã nguồn |
| Bán tại quầy/tạo đơn | Tìm tên/mã SKU/biến thể, tạo giỏ, chọn khách tùy ý, nhận một phần tiền, tạo đơn | Chủ cửa hàng/quản lý/thu ngân | Đã có; gọi hàm biên `create-order`, phía máy chủ/thủ tục RPC á từ cơ sở dữ liệu và giữ tồn trong cùng giao dịch, chống tạo trùng khi gửi lại |
| Quản lý đơn | Danh sách tối đa 250 đơn; đơn bán tại quầy tạo thẳng ở trạng thái đã xác nhận; đơn trực tuyến chờ xác nhận và giữ tồn; xác nhận/hủy đơn trực tuyến, ghi nhiều khoản thu thủ công, hoàn tất (xuất tồn), hủy (nhả tồn) | Giao diện và máy chủ cho chủ cửa hàng/quản lý/thu ngân; xác nhận đơn trực tuyến qua hàm biên và thủ tục RPC có kiểm tra thành viên/vai trò | Đã có; trạng thái gồm `draft` (nháp), `pending_confirmation` (chờ xác nhận), `confirmed` (đã xác nhận), `fulfilled` (hoàn tất), `cancelled` (đã hủy). Chưa có quy trình giao hàng |
| Danh mục và SKU | Tạo sản phẩm+mã SKU, thêm biến thể, cập nhật giá, bật/tắt kinh doanh, tải ảnh và hiển thị ảnh thu nhỏ | Chủ cửa hàng/quản lý được ghi và tải ảnh; thành viên cửa hàng đọc theo chính sách RLS; ảnh thu nhỏ công khai từ kho lưu trữ riêng | Đã có. Lưu ý sản phẩm/biến thể hiện không có `store_id`; chính sách danh mục dựa trên vai trò ở bất kỳ cửa hàng nào, nên danh mục chưa được tách riêng theo cửa hàng |
| Kho | Nhập/điều chỉnh có lý do; nhập hàng loạt tối đa 200 dòng bằng tệp CSV; xem tồn khả dụng/đang giữ, sổ biến động kho chỉ ghi thêm, cảnh báo ngưỡng thấp | Chủ cửa hàng/quản lý/nhân viên kho được ghi; quyền xem sổ biến động phụ thuộc vai trò (chủ cửa hàng/quản lý/nhân viên kho/kế toán) | Đã có; qua `manage-operations` + thủ tục RPC. Kiểm kê theo đợt, chuyển kho, xuất/giao hàng cho đơn vị vận chuyển chưa có giao diện |
| Khách hàng | Xem hồ sơ/lịch sử đơn, tạo hồ sơ tên và điện thoại | Màn hình khách hàng cho chủ cửa hàng/quản lý/thu ngân; kế toán có quyền đọc qua RLS nhưng không có màn hình | Đã có một phần; RLS cho phép nhân viên bán hàng cập nhật, nhưng giao diện hiện chỉ thấy tạo và đọc, chưa có đầy đủ luồng sửa/xóa |
| Báo cáo | Doanh số, số đơn, đã thu/còn phải thu, tồn thấp theo khoảng ngày | Chủ cửa hàng/quản lý/kế toán | Đã có báo cáo tổng quan; chưa thấy xuất báo cáo hay báo cáo kế toán tổng hợp |
| Phân quyền | Tạo/cập nhật thành viên và vai trò cửa hàng | Chỉ chủ cửa hàng; RPC bảo vệ không cho xóa chủ cửa hàng cuối cùng | Đã có; có ghi nhận nhật ký kiểm toán khi thay đổi quyền/vai trò |
| Nhật ký sự kiện thống nhất (Audit Trail) | Ghi nhận bất biến (append-only) ai tạo/xác nhận/hủy/hoàn tất đơn, ai thay đổi tồn kho, ai thay đổi quyền, trước → sau, thời gian, nguồn thao tác (POS/Shop/Kho/Quản trị), lý do và tham chiếu | Thành viên cửa hàng theo quyền đọc tương ứng (báo cáo, đơn hàng, kho, quản lý thành viên) | Đã có; bảng `public.audit_events` bảo vệ bất biến bằng trigger, tích hợp ghi sự kiện nguyên tử trong các thủ tục RPC, hỗ trợ truy vấn qua `get_audit_events` và giao diện "Nhật ký sự kiện" |
| Time Machine (Du hành thời gian) | Phục dựng chính xác số lượng và giá trị tồn kho tại bất kỳ mốc thời gian quá khứ nào bằng cách tua ngược sổ kho bất biến | Quản lý kho, quản lý cửa hàng, chủ cửa hàng | Đã có; qua thủ tục `get_inventory_as_of` và tab Time Machine với thanh chọn thời gian và nút mốc nhanh (24h, 7 ngày, 30 ngày) |
| Data Genealogy (Phả hệ dữ liệu - Why?) | Giải trình căn nguyên số liệu tồn kho: phân rã số tồn thành nhập NCC, xuất bán, kiểm kê điều chỉnh, giữ chỗ; timeline 30 giao dịch gần nhất | Quản lý kho, quản lý, chủ cửa hàng | Đã có; qua thủ tục `explain_inventory_genealogy` và giao diện bóc tách phả hệ theo từng SKU |
| Business Copilot | Đề xuất hành động kinh doanh có căn cứ: gợi ý đặt hàng an toàn (reorder), phát hiện hàng ứ đọng vốn >60 ngày (dead stock), cảnh báo công nợ rò rỉ | Chủ cửa hàng, quản lý, thu ngân | Đã có; qua thủ tục `get_business_copilot_insights` dựa trên vận tốc bán hàng thực tế và công thức tồn kho an toàn |
| Inventory Detective | Thám tử tự động quét rủi ro ngầm: zombie reservations (đơn giữ tồn quá hạn), nguy cơ đứt hàng khẩn cấp (<3 ngày tồn), cảnh báo hao hụt/thất thoát kiểm kê | Chủ cửa hàng, quản lý, nhân viên kho | Đã có; qua thủ tục `detect_inventory_anomalies` với mức độ nghiêm trọng và gợi ý hành động cụ thể |
| Scenario Simulator (Bộ mô phỏng What-If) | Mô phỏng kịch bản không làm biến đổi dữ liệu thật: tăng trưởng nhu cầu đợt sale (+% surge), nhà cung cấp giao trễ (delay days); dự báo ngày đứt hàng, doanh thu nguy cơ mất mát và lượng tồn đệm an toàn | Chủ cửa hàng, quản lý | Đã có; qua thủ tục `simulate_inventory_scenario` và giao diện mô phỏng tham số linh hoạt |
| Inventory Firewall (Tường lửa kho) | Giám sát và thực thi an toàn: giải phóng đơn zombie 1-click, bảo vệ chống tồn âm (overdraft protection), khóa luồng concurrency-safe, kiểm toán tính toàn vẹn sổ kho (Ledger Continuity Score 100%) | Chủ cửa hàng, quản lý | Đã có; qua thủ tục `firewall_release_zombie_reservations`, trigger bất biến và bảng kiểm soát an toàn |
| Cửa hàng trực tuyến | Danh mục công khai, tìm kiếm, giỏ hàng; gửi đơn sau khi đăng nhập, lưu thông tin nhận hàng, tạo đơn trực tuyến chờ xác nhận; khách xem lịch sử/trạng thái đơn tại hồ sơ | Khách chưa đăng nhập chỉ duyệt danh mục; người mua đã đăng nhập đặt đơn và đọc đơn của chính mình qua chính sách RLS. Owner cấu hình một cửa hàng/kho phục vụ Shop; chủ cửa hàng/quản lý/thu ngân xử lý đơn trong màn hình Đơn hàng | Migration và Edge Function đọc/đặt hàng tại địa điểm đã cấu hình đã deploy; cần phát hành frontend mới để đưa giao diện quản lý chuỗi lên web. Chưa có theo dõi giao hàng hoặc thanh toán trực tuyến |
| Thanh toán/đổi trả | Ghi nhận khoản thu thủ công có cơ chế chống ghi trùng | Giao diện cho chủ cửa hàng/quản lý/thu ngân; phía máy chủ còn cho kế toán gọi `record_payment` | Thu thủ công đã có; chưa có cổng thanh toán, webhook, hoàn tiền/trả hàng |

### Các điểm cần hiểu đúng về quyền

- Việc ẩn màn hình trong React chỉ điều khiển giao diện; quyền thực sự nằm ở chính sách RLS, hàm biên và thủ tục RPC trong migration `20261023010000_complete_single_store_mvp.sql` cùng các migration tiếp theo.
- RLS tách dữ liệu giao dịch theo thành viên/cửa hàng ở nhiều bảng; sản phẩm/biến thể vẫn dùng chung toàn hệ thống theo lược đồ hiện tại. Tạo nhiều cửa hàng không tự tách danh mục. Shop công khai dùng một địa điểm được owner cấu hình; cần thiết kế riêng nếu sau này muốn storefront độc lập cho từng cửa hàng.
- Kế toán là ví dụ về khác biệt giữa giao diện và máy chủ: vai trò được phép ghi nhận thanh toán trong hàm biên nhưng không thấy menu đơn hàng. Nếu đây là chủ đích, nên giữ rõ trong ma trận; nếu không, cần đồng bộ giao diện và quyền.
- Giao diện chỉ hiện nút xác nhận đơn trực tuyến cho người có `orders.manage`; thủ tục RPC hiện giới hạn thao tác này cho thành viên có vai trò chủ cửa hàng/quản lý/thu ngân. Kế toán và nhân viên kho không xác nhận đơn.
- Đơn trực tuyến yêu cầu người mua đăng nhập để liên kết lịch sử đơn với tài khoản. Danh mục vẫn công khai; không thể gửi đơn với tư cách khách chưa đăng nhập.
- Quản lý/thu ngân có thể xác nhận hoặc hủy đơn qua hộp thoại trình duyệt; chưa thấy ngưỡng phê duyệt, phân tách nhiệm vụ hay nhật ký kiểm toán như một số yêu cầu trong bản nháp.

Kết quả là: **quản trị nhiều cửa hàng và cấu hình một địa điểm cho Shop đã được triển khai ở backend Cloud; giao diện quản lý có trong mã nguồn**. Cần phát hành frontend mới để owner dùng giao diện này trên web production. Đơn trực tuyến yêu cầu người mua đăng nhập, chờ cửa hàng xác nhận và giữ tồn trong lúc chờ; khách xem trạng thái đơn trong hồ sơ, cửa hàng xử lý ở màn hình Đơn hàng. Các phạm vi còn thiếu gồm tách danh mục theo cửa hàng, điều phối/theo dõi giao hàng, cổng thanh toán và đổi trả/hoàn tiền.