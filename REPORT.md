# BÁO CÁO ĐỒ ÁN: HỆ THỐNG QUẢN LÝ BÁN HÀNG 

---

## CHƯƠNG 1: GIỚI THIỆU ĐỀ TÀI

### 1.1. Lý do chọn đề tài

Trong hoạt động bán lẻ hiện đại, các cửa hàng ngày càng có nhu cầu kết hợp nhiều kênh kinh doanh, bao gồm bán hàng trực tiếp tại quầy thông qua hệ thống POS (Point of Sale) và tiếp nhận đơn hàng trực tuyến thông qua các nền tảng thương mại điện tử hoặc cửa hàng trực tuyến. Điều này đặt ra yêu cầu về khả năng quản lý tập trung các hoạt động bán hàng, hàng tồn kho, đơn hàng và công nợ, đồng thời đảm bảo tính nhất quán của dữ liệu giữa các kênh.

Hiện nay, trên thị trường có nhiều giải pháp quản lý bán lẻ như KiotViet, Sapo, Haravan và Odoo POS, cung cấp các chức năng hỗ trợ quản lý bán hàng và vận hành cửa hàng ở nhiều quy mô khác nhau. Tuy nhiên, bên cạnh các chức năng quản lý nghiệp vụ cơ bản, việc xây dựng một hệ thống có khả năng kiểm soát chặt chẽ tính toàn vẹn dữ liệu, truy vết lịch sử giao dịch và hỗ trợ phân tích hoạt động kinh doanh vẫn đặt ra nhiều yêu cầu kỹ thuật đáng quan tâm, đặc biệt trong các tình huống sau:

- **Đảm bảo tính nhất quán tồn kho khi có giao dịch đồng thời:** Khi nhiều thu ngân hoặc khách hàng trực tuyến cùng đặt mua một sản phẩm trong khoảng thời gian gần nhau, việc kiểm tra số lượng tồn kho và cập nhật dữ liệu không được kiểm soát chặt chẽ có thể dẫn đến tình trạng bán vượt số lượng hàng thực tế (*overselling*) hoặc sai lệch tồn kho do tranh chấp dữ liệu (*race condition*).

- **Khả năng truy vết và giải trình dữ liệu:** Khi phát sinh sai lệch về số lượng hàng tồn kho hoặc thông tin đơn hàng, người quản lý cần xác định được nguyên nhân, người thực hiện và các giao dịch liên quan. Đồng thời, hệ thống cần hỗ trợ tra cứu lịch sử biến động để phục vụ đối soát và kiểm tra trạng thái dữ liệu tại những thời điểm trước đó.

- **Đảm bảo tính toàn vẹn của nhật ký nghiệp vụ:** Các thao tác quan trọng như nhập kho, xuất kho, điều chỉnh tồn kho, cập nhật đơn hàng và công nợ cần được ghi nhận đầy đủ cùng thông tin về người thực hiện, thời gian và nội dung thay đổi. Việc lưu trữ giá trị trước và sau khi cập nhật giúp tăng khả năng kiểm toán, hạn chế việc chỉnh sửa lịch sử thiếu kiểm soát và nâng cao tính minh bạch trong vận hành.

- **Nâng cao khả năng giám sát và hỗ trợ ra quyết định:** Bên cạnh các báo cáo thống kê truyền thống, hệ thống cần có khả năng phát hiện những tình huống bất thường như hàng tồn dưới ngưỡng an toàn, đơn hàng giữ tồn quá hạn, hàng hóa tồn đọng hoặc công nợ đến hạn. Các cảnh báo và công cụ phân tích giúp người quản lý chủ động hơn trong việc kiểm soát hoạt động kinh doanh.

Từ những yêu cầu trên, đề tài định hướng xây dựng một hệ thống quản lý bán lẻ tích hợp, kết hợp hoạt động bán hàng tại quầy (POS) và bán hàng trực tuyến thông qua Online Storefront (`/shop`). Hệ thống tập trung vào việc nâng cao tính toàn vẹn dữ liệu, khả năng kiểm toán và hỗ trợ vận hành thông qua các cơ chế và công nghệ sau:

| Tiêu chí | Giải pháp được lựa chọn trong đề tài |
|:---|:---|
| **Mô hình bán hàng** | Kết hợp POS tại quầy và Online Storefront (`/shop`), sử dụng chung nguồn dữ liệu nghiệp vụ. |
| **Quản lý tồn kho** | Phân biệt tồn kho thực tế (`on_hand`), tồn kho giữ chỗ (`reserved`) và tồn kho khả dụng (`available = on_hand - reserved`), kết hợp sổ ghi nhận biến động kho (*Inventory Ledger*). |
| **Xử lý giao dịch đồng thời** | Sử dụng khóa bản ghi ở cấp cơ sở dữ liệu (`SELECT ... FOR UPDATE`) kết hợp `Idempotency Key` nhằm kiểm soát tranh chấp cập nhật và hạn chế xử lý giao dịch trùng lặp. |
| **Kiểm toán và truy vết** | Xây dựng nhật ký kiểm toán tập trung (*Unified Audit Trail*), ghi nhận người thực hiện, thời điểm, đối tượng và nội dung thay đổi theo mô hình Before/After. |
| **Giám sát và phân tích vận hành** | Tích hợp các chức năng cảnh báo, theo dõi tồn kho, quản lý công nợ và phân tích dữ liệu kinh doanh. |
| **Hỗ trợ nghiệp vụ bằng AI** | Xây dựng trợ lý AI kết nối với 8 công cụ nghiệp vụ (*Tools*), hỗ trợ truy vấn và khai thác dữ liệu thông qua các chức năng được kiểm soát. |

Thông qua đề tài, nhóm hướng đến việc vận dụng các kiến thức về phát triển ứng dụng web, thiết kế cơ sở dữ liệu, xử lý giao dịch đồng thời và tích hợp trí tuệ nhân tạo để giải quyết các bài toán thực tế trong quản lý bán lẻ. Điểm trọng tâm của hệ thống không chỉ nằm ở việc cung cấp các chức năng quản lý bán hàng, mà còn ở khả năng đảm bảo tính nhất quán dữ liệu, duy trì lịch sử nghiệp vụ có thể truy vết và hỗ trợ người quản lý đưa ra quyết định dựa trên dữ liệu.
### 1.2. Mục tiêu đề tài

Đề tài hướng đến xây dựng một hệ thống quản lý bán lẻ tích hợp, đáp ứng các yêu cầu quản lý hoạt động kinh doanh đa kênh, đảm bảo tính toàn vẹn dữ liệu và hỗ trợ giám sát vận hành. Các mục tiêu cụ thể bao gồm:

1. **Xây dựng hệ thống quản lý bán hàng đa kênh:** Phát triển hệ thống hỗ trợ bán hàng trực tiếp tại quầy (POS) và bán hàng trực tuyến thông qua Online Storefront (`/shop`). Cung cấp các chức năng quản lý danh mục sản phẩm và SKU, kho hàng, khách hàng, đơn hàng, báo cáo kinh doanh và phân quyền truy cập theo vai trò (RBAC) trong mô hình đa cửa hàng.

2. **Đảm bảo tính toàn vẹn dữ liệu và an toàn giao dịch:** Áp dụng nguyên tắc *Single Source of Truth* tại tầng cơ sở dữ liệu, đảm bảo dữ liệu nghiệp vụ được quản lý tập trung và nhất quán giữa các kênh bán hàng. Triển khai các cơ chế kiểm soát giao dịch đồng thời nhằm hạn chế tình trạng bán vượt tồn kho, ngăn ngừa xử lý giao dịch trùng lặp, đồng thời xây dựng sổ ghi nhận biến động kho (Inventory Ledger) và nhật ký kiểm toán (Audit Trail) phục vụ truy vết nghiệp vụ.

3. **Phát triển các công cụ giám sát và trí tuệ vận hành:** Xây dựng 6 phân hệ chuyên sâu gồm Audit Trail, Time Machine, Data Genealogy, Business Copilot, Inventory Detective và Scenario Simulator & Firewall. Các phân hệ tập trung vào kiểm toán, phục dựng trạng thái dữ liệu, truy xuất nguồn gốc biến động, phân tích hoạt động kinh doanh, phát hiện bất thường tồn kho và mô phỏng các kịch bản vận hành.

4. **Tích hợp trợ lý AI hỗ trợ nghiệp vụ:** Phát triển trợ lý AI (`ai-assistant`) kết nối với 8 công cụ nghiệp vụ (*Tools*), cho phép người dùng truy vấn thông tin và khai thác dữ liệu kinh doanh bằng ngôn ngữ tự nhiên. Trợ lý sử dụng dữ liệu nghiệp vụ hiện có để cung cấp thông tin và hỗ trợ người quản lý trong quá trình ra quyết định.

### 1.3. Đối tượng và phạm vi nghiên cứu

**1.3.1. Đối tượng phục vụ**

Hệ thống hướng đến hai nhóm đối tượng chính:

- **Nhân sự nội bộ cửa hàng:**
  - Chủ cửa hàng (`owner`): Quản lý tổng thể hoạt động kinh doanh và cấu hình hệ thống.
  - Quản lý (`manager`): Giám sát hoạt động bán hàng, tồn kho và nhân sự trong phạm vi được phân quyền.
  - Thu ngân (`cashier`): Thực hiện giao dịch bán hàng tại quầy POS và xử lý đơn hàng.
  - Nhân viên kho (`stock_clerk`): Thực hiện các nghiệp vụ nhập kho, xuất kho và điều chỉnh tồn kho.
  - Kế toán (`accountant`): Theo dõi thanh toán, công nợ và các số liệu liên quan đến tài chính.

- **Khách hàng trực tuyến:** Truy cập cửa hàng trực tuyến (`/shop`) để xem danh mục sản phẩm, lựa chọn hàng hóa, đặt hàng và theo dõi trạng thái đơn hàng cá nhân.

**1.3.2. Phạm vi thực hiện**

Trong giới hạn của đồ án, hệ thống tập trung triển khai các chức năng và nghiệp vụ sau:

- **Quản lý hệ thống:** Hỗ trợ mô hình đa cửa hàng, đa kho hàng; quản lý tập trung danh mục sản phẩm và SKU dùng chung toàn hệ thống; phân quyền người dùng theo vai trò và phạm vi cửa hàng.
- **Quản lý bán hàng:** Hỗ trợ quy trình bán hàng tại quầy POS và tiếp nhận đơn đặt hàng trực tuyến thông qua `/shop`; thực hiện các nghiệp vụ duyệt, hủy và hoàn tất đơn hàng.
- **Quản lý thanh toán:** Hỗ trợ ghi nhận thanh toán thủ công bằng tiền mặt (`cash`) và chuyển khoản ngân hàng (`bank_transfer`), cho phép một đơn hàng được thanh toán thành nhiều đợt.
- **Quản lý kho hàng:** Hỗ trợ nhập kho, điều chỉnh tồn kho, quản lý số lượng hàng giữ chỗ và theo dõi lịch sử biến động kho.
- **Quản lý dữ liệu:** Hỗ trợ nhập dữ liệu sản phẩm và các thông tin liên quan thông qua tệp CSV, với giới hạn tối đa 200 dòng cho mỗi lần nhập.
- **Giám sát và phân tích:** Cung cấp các công cụ kiểm toán, truy vết dữ liệu, phân tích tồn kho, mô phỏng kịch bản và trợ lý AI phục vụ khai thác thông tin nghiệp vụ.

**1.3.3. Giới hạn của đề tài**

Đề tài tập trung vào các nghiệp vụ quản lý và kiểm soát nội bộ, do đó một số chức năng chưa nằm trong phạm vi triển khai hiện tại:

- Chưa tích hợp các cổng thanh toán trực tuyến như VNPay, MoMo; việc xác nhận thanh toán được thực hiện thông qua ghi nhận thủ công.
- Chưa triển khai tích hợp với các đơn vị vận chuyển bên thứ ba và hệ thống theo dõi giao hàng.
- Chưa triển khai đầy đủ quy trình đổi trả hàng và hoàn tiền sau giao dịch.
- Các chức năng AI tập trung vào truy vấn và hỗ trợ nghiệp vụ thông qua những công cụ được cung cấp, không thay thế quyền phê duyệt và thực hiện giao dịch của người dùng.

### 1.4. Phương pháp nghiên cứu

Để thực hiện các mục tiêu đề ra, đề tài sử dụng kết hợp các phương pháp nghiên cứu, phân tích, thiết kế và kiểm thử hệ thống như sau:

1. **Phương pháp khảo sát và phân tích nghiệp vụ:** Tìm hiểu quy trình quản lý bán hàng tại quầy và bán hàng trực tuyến thông qua việc tham khảo, đối chiếu các giải pháp phổ biến như KiotViet, Sapo, Haravan và Odoo POS. Từ đó xác định các yêu cầu chức năng, yêu cầu phi chức năng và những bài toán kỹ thuật cần giải quyết trong phạm vi đề tài.

2. **Phương pháp thiết kế hướng dữ liệu (Database-first):** Ưu tiên thiết kế cơ sở dữ liệu quan hệ trước khi phát triển các thành phần giao diện và ứng dụng. Tập trung xây dựng mô hình dữ liệu, khóa chính, khóa ngoại, ràng buộc toàn vẹn, cơ chế xử lý giao dịch, các hàm nghiệp vụ ở tầng cơ sở dữ liệu (RPC) và chính sách kiểm soát truy cập theo hàng (RLS). Cách tiếp cận này nhằm đảm bảo các quy tắc nghiệp vụ quan trọng được kiểm soát tập trung tại tầng dữ liệu.

3. **Phương pháp phát triển và tích hợp hệ thống:** Triển khai các phân hệ theo hướng mô-đun, kết nối giao diện người dùng với các chức năng nghiệp vụ và cơ sở dữ liệu. Tích hợp trợ lý AI thông qua các công cụ nghiệp vụ (Tools), giới hạn quyền truy cập và thao tác theo phạm vi chức năng được cho phép.

4. **Phương pháp kiểm thử và đánh giá thực nghiệm:** Sử dụng các công cụ kiểm tra tự động để đánh giá tính đúng đắn của mã nguồn và các chức năng nghiệp vụ, bao gồm:
   - `tsc -b`: Kiểm tra kiểu dữ liệu và lỗi TypeScript trong quá trình biên dịch.
   - `deno check`: Kiểm tra tính hợp lệ và kiểu dữ liệu của mã nguồn Deno.
   - `oxlint`: Phân tích mã nguồn và phát hiện các vấn đề về quy tắc lập trình.
   - `pgTAP`: Thực hiện kiểm thử tự động các chức năng và ràng buộc nghiệp vụ tại tầng cơ sở dữ liệu thông qua bộ kiểm thử `sales_mvp.sql`.

   Kết quả kiểm thử được sử dụng để đánh giá mức độ đáp ứng yêu cầu của hệ thống, đặc biệt đối với các quy tắc phân quyền, tính toàn vẹn dữ liệu và xử lý giao dịch nghiệp vụ.
---

## CHƯƠNG 2: CƠ SỞ LÝ THUYẾT (THEORETICAL BACKGROUND)

### 2.1. Công nghệ cốt lõi và lý do lựa chọn

Hệ thống được xây dựng dựa trên kiến trúc ứng dụng web hiện đại, kết hợp các công nghệ phát triển giao diện, quản lý dữ liệu, xử lý nghiệp vụ phía máy chủ và lưu trữ cơ sở dữ liệu quan hệ. Các công nghệ được lựa chọn dựa trên yêu cầu về khả năng mở rộng, tính nhất quán dữ liệu, bảo mật và hiệu quả phát triển.

- **Frontend — React 19, TypeScript và Vite:** React sử dụng kiến trúc dựa trên thành phần (*Component-based Architecture*), cho phép xây dựng giao diện người dùng theo các thành phần độc lập và có khả năng tái sử dụng. TypeScript bổ sung hệ thống kiểu dữ liệu tĩnh, giúp phát hiện nhiều lỗi trong quá trình phát triển. Vite cung cấp môi trường phát triển với cơ chế HMR (*Hot Module Replacement*) và quy trình đóng gói ứng dụng tối ưu, phù hợp với mô hình ứng dụng web đơn trang (SPA).

- **Quản lý trạng thái và biểu mẫu — TanStack Query v5, React Hook Form:** TanStack Query hỗ trợ quản lý trạng thái dữ liệu từ máy chủ (*Server State*), bao gồm truy vấn, lưu cache, đồng bộ và làm mới dữ liệu sau các thao tác thay đổi. Trong hệ thống, cơ chế `invalidateQueries` được sử dụng để làm mới các dữ liệu liên quan sau những giao dịch như tạo đơn hàng hoặc nhập kho. React Hook Form hỗ trợ quản lý trạng thái biểu mẫu và kiểm tra dữ liệu đầu vào với chi phí render thấp, phù hợp với các biểu mẫu nghiệp vụ có nhiều trường thông tin.

- **Backend Serverless — Supabase Edge Functions (Deno):** Edge Functions cung cấp môi trường thực thi các chức năng phía máy chủ mà không cần tự quản lý hạ tầng máy chủ. Các hàm được triển khai bằng Deno, đảm nhiệm việc xác thực yêu cầu thông qua JWT, kiểm tra quyền truy cập theo thành viên cửa hàng (`store_memberships`), xử lý dữ liệu nhập hàng loạt từ CSV và tích hợp các dịch vụ AI. Ngoài ra, Edge Functions hỗ trợ truyền tải phản hồi dạng luồng thông qua Server-Sent Events (SSE).

- **Cơ sở dữ liệu — Supabase PostgreSQL 17 (PL/pgSQL và RLS):** PostgreSQL là hệ quản trị cơ sở dữ liệu quan hệ hỗ trợ các giao dịch tuân thủ nguyên tắc ACID, đảm bảo tính nguyên tử, nhất quán, cô lập và bền vững của dữ liệu. PL/pgSQL được sử dụng để xây dựng các hàm nghiệp vụ và thủ tục gọi từ xa (RPC), cho phép thực hiện nhiều thao tác dữ liệu trong cùng một giao dịch. Bên cạnh đó, Row-Level Security (RLS) hỗ trợ kiểm soát quyền truy cập ở cấp bản ghi, kết hợp với Trigger để thực thi các quy tắc bảo vệ dữ liệu tại tầng cơ sở dữ liệu.

### 2.2. Lý thuyết chuyên ngành áp dụng

#### 2.2.1. Kiểm soát đồng thời (Concurrency Control) và phòng tránh Deadlock

Trong hệ thống bán lẻ, nhiều giao dịch có thể đồng thời truy cập và cập nhật số lượng tồn kho của cùng một sản phẩm. Nếu không có cơ chế kiểm soát phù hợp, các giao dịch có thể đọc cùng một giá trị tồn kho và ghi đè kết quả của nhau, dẫn đến sai lệch dữ liệu hoặc bán vượt số lượng hàng thực tế (*Overselling*).

Để giải quyết vấn đề này, hệ thống áp dụng cơ chế khóa bi quan (*Pessimistic Locking*) thông qua câu lệnh `SELECT ... FOR UPDATE` trên bảng `inventory_balances`. Cơ chế này khóa các bản ghi tồn kho được giao dịch sử dụng, ngăn các giao dịch khác cập nhật cùng bản ghi cho đến khi giao dịch hiện tại hoàn tất.

Đối với giao dịch tác động đến nhiều sản phẩm, các bản ghi được khóa theo thứ tự `variant_id` xác định (*Deterministic Ordering*). Việc thống nhất thứ tự lấy khóa giúp giảm nguy cơ xảy ra deadlock do các giao dịch chiếm giữ tài nguyên theo thứ tự khác nhau.

Nhờ đó, hệ thống kiểm soát tốt hơn các giao dịch nhập, xuất và giữ chỗ tồn kho, đảm bảo việc cập nhật số lượng được thực hiện nhất quán trong môi trường truy cập đồng thời.

#### 2.2.2. Sổ giao dịch bất biến và Kiểm toán dữ liệu (Append-only Ledger & Audit Trail)

Trong các hệ thống quản lý nghiệp vụ, việc lưu trữ trạng thái hiện tại chưa đủ để giải thích quá trình hình thành dữ liệu. Vì vậy, cần có cơ chế ghi nhận các biến động phát sinh và duy trì lịch sử thao tác để phục vụ đối soát, kiểm toán và truy vết.

Hệ thống áp dụng mô hình ghi nhận nối tiếp (*Append-only*) đối với hai nhóm dữ liệu:

- **Inventory Ledger:** Ghi nhận các biến động tồn kho như nhập hàng, xuất hàng, giữ chỗ, giải phóng hàng giữ chỗ và điều chỉnh tồn kho. Mỗi bản ghi thể hiện nội dung biến động và thông tin liên quan đến giao dịch phát sinh.
- **Audit Trail:** Ghi nhận các thao tác nghiệp vụ quan trọng, bao gồm người thực hiện, thời điểm, đối tượng bị tác động và dữ liệu trước/sau khi thay đổi (*Before/After Diff*).

Tính chất chỉ ghi thêm được tăng cường thông qua các Trigger ở tầng cơ sở dữ liệu nhằm ngăn chặn thao tác `UPDATE` và `DELETE` trực tiếp trên các bảng lịch sử.

Dựa trên dữ liệu biến động được lưu trữ, hệ thống áp dụng nguyên lý tái dựng trạng thái (*State Reconstruction*) để tính toán trạng thái tồn kho tại những thời điểm trong quá khứ. Đây là cơ sở triển khai chức năng Time Machine. Đồng thời, việc liên kết các bản ghi biến động với giao dịch nguồn hỗ trợ truy xuất nguồn gốc dữ liệu (*Data Genealogy*).

#### 2.2.3. Tính lũy đẳng (Idempotency)

Trong môi trường mạng, một yêu cầu có thể được gửi lại nhiều lần do mất kết nối, hết thời gian chờ hoặc client không nhận được phản hồi từ máy chủ. Nếu hệ thống xử lý mỗi lần gửi như một giao dịch mới, các nghiệp vụ như tạo đơn hàng, thanh toán hoặc nhập kho có thể bị thực hiện lặp lại.

Tính lũy đẳng (*Idempotency*) là thuộc tính đảm bảo việc thực hiện một yêu cầu nhiều lần với cùng định danh không làm phát sinh thêm các tác động nghiệp vụ ngoài kết quả của lần xử lý đầu tiên.

Hệ thống sử dụng `idempotency_key` để định danh các yêu cầu nghiệp vụ cần bảo vệ. Kết hợp với cơ chế PostgreSQL Advisory Lock và ràng buộc duy nhất tại cơ sở dữ liệu, hệ thống kiểm soát các yêu cầu đồng thời sử dụng cùng một khóa. Kết quả xử lý được lưu trữ để những lần gửi lại có thể nhận được kết quả tương ứng mà không thực hiện lại giao dịch.

Cơ chế này giúp hạn chế tạo đơn hàng trùng lặp, ghi nhận thanh toán nhiều lần hoặc cập nhật tồn kho lặp lại do yêu cầu được gửi lại.

#### 2.2.4. Kiểm soát truy cập dựa trên vai trò (RBAC) kết hợp Row-Level Security (RLS)

RBAC (*Role-Based Access Control*) là mô hình phân quyền trong đó quyền truy cập được gán cho các vai trò, sau đó người dùng được cấp quyền thông qua vai trò tương ứng. Mô hình này phù hợp với hệ thống bán lẻ có nhiều nhóm nhân sự như chủ cửa hàng, quản lý, thu ngân, nhân viên kho và kế toán.

Trong đề tài, cơ chế phân quyền được triển khai kết hợp ở nhiều lớp:

- **Lớp giao diện:** Kiểm soát việc hiển thị các chức năng và điều hướng dựa trên vai trò người dùng. Thành phần giao diện như `Sidebar.tsx` hỗ trợ trải nghiệm sử dụng nhưng không được xem là cơ chế bảo mật.
- **Lớp xử lý nghiệp vụ:** Edge Functions xác thực JWT, kiểm tra tư cách thành viên cửa hàng và quyền thực hiện thao tác trước khi xử lý yêu cầu.
- **Lớp cơ sở dữ liệu:** PostgreSQL RLS áp dụng các chính sách kiểm soát truy cập ở cấp bản ghi, giới hạn dữ liệu mà người dùng được phép đọc hoặc thay đổi theo quyền và phạm vi cửa hàng.

Việc kết hợp RBAC và RLS giúp phân tách quyền thực hiện chức năng với quyền truy cập dữ liệu, hạn chế nguy cơ người dùng truy cập trái phép dữ liệu ngoài phạm vi được cấp quyền.

#### 2.2.5. AI Agent, Function Calling và Server-Sent Events (SSE)

Trong các ứng dụng AI hiện đại, Function Calling cho phép mô hình ngôn ngữ lựa chọn và yêu cầu thực thi các công cụ bên ngoài để truy xuất dữ liệu hoặc thực hiện những tác vụ cụ thể. Cơ chế này giúp kết nối khả năng xử lý ngôn ngữ tự nhiên của mô hình với dữ liệu nghiệp vụ thực tế.

Trong đề tài, trợ lý AI sử dụng Function Calling của Gemini API để kết nối với 8 công cụ nghiệp vụ (*Tools*) phục vụ truy vấn dữ liệu trong PostgreSQL. Khi nhận được yêu cầu từ người dùng, mô hình có thể lựa chọn công cụ phù hợp, truyền tham số cần thiết và sử dụng kết quả trả về để xây dựng câu trả lời.

Các công cụ nghiệp vụ đóng vai trò trung gian giữa mô hình AI và dữ liệu hệ thống. Việc giới hạn công cụ, kiểm tra tham số và kiểm soát quyền truy cập giúp giảm nguy cơ truy vấn sai phạm vi hoặc tạo ra thông tin không có căn cứ từ dữ liệu nghiệp vụ.

Để cải thiện trải nghiệm tương tác, hệ thống sử dụng Server-Sent Events (SSE) để truyền phản hồi theo từng phần từ máy chủ đến trình duyệt. SSE là cơ chế giao tiếp một chiều dựa trên HTTP, cho phép máy chủ gửi các sự kiện đến client trong khi kết nối vẫn được duy trì.

Thông qua sự kết hợp giữa Function Calling và SSE, trợ lý AI có thể truy xuất dữ liệu nghiệp vụ thông qua các công cụ được kiểm soát và hiển thị nội dung phản hồi dần theo thời gian thực, thay vì phải chờ toàn bộ câu trả lời được tạo hoàn chỉnh.

---

## CHƯƠNG 3: PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG (SYSTEM ANALYSIS AND DESIGN)

### 3.1. Phân tích yêu cầu chức năng (Functional Requirements)

Hệ thống phân tách 5 vai trò nội bộ (`owner`, `manager`, `cashier`, `stock_clerk`, `accountant`) với **13 quyền chi tiết** (`sales.create`, `orders.read`, `orders.manage`, `payments.read`, `payments.manage`, `customers.read`, `customers.manage`, `products.read`, `products.manage`, `inventory.read`, `inventory.manage`, `reports.read`, `members.manage`) và nhóm **Khách mua trực tuyến**:

- **Bán hàng tại quầy (POS)**: Tìm sản phẩm/SKU, xem gợi ý bán chạy 90 ngày, tạo giỏ, chọn khách hàng, nhận thanh toán ban đầu, tạo đơn xác nhận ngay.
- **Cửa hàng trực tuyến (`/shop`)**: Duyệt danh mục công khai (không cần đăng nhập); đăng nhập để đặt hàng (`pending_confirmation` + giữ tồn), xem lịch sử đơn tại `/profile`.
- **Quản lý đơn hàng**: Theo dõi tối đa 250 đơn gần nhất; duyệt/hủy đơn online; thu tiền nhiều đợt (`cash`/`bank_transfer`); hoàn tất xuất kho (`fulfilled`).
- **Quản lý danh mục & SKU**: Tạo sản phẩm, thêm biến thể SKU, cập nhật giá bán, bật/tắt kinh doanh, tải ảnh lên Storage.
- **Quản lý kho**: Nhập kho (`receipt`), điều chỉnh tồn (`adjustment`) bắt buộc ghi lý do (1–500 ký tự), nhập lô CSV tối đa 200 dòng (xử lý song song 10 dòng/lần), xem sổ biến động kho.
- **Khách hàng & Báo cáo**: Quản lý hồ sơ khách hàng; xem báo cáo doanh số, số đơn, đã thu/còn phải thu, cảnh báo tồn thấp ($\le 3$).
- **Phân quyền thành viên**: Chủ cửa hàng (`owner`) gán/cập nhật vai trò, có cơ chế bảo vệ không xóa `owner` cuối cùng.
- **Trí tuệ Vận hành & Trợ lý AI**: 6 phân hệ (*Audit Trail, Time Machine, Data Genealogy, Business Copilot, Inventory Detective, Scenario Simulator & Firewall*) và Trợ lý AI hỏi đáp trực tiếp.

#### Sơ đồ Use Case tổng quát theo tác nhân

```mermaid
flowchart TB
  subgraph STORE["Hoạt động Nội bộ Cửa hàng"]
    OWNER["Chủ cửa hàng (owner)"]
    MGR["Quản lý (manager)"]
    CASHIER["Thu ngân (cashier)"]
    CLERK["Nhân viên kho (stock_clerk)"]
    ACC["Kế toán (accountant)"]

    UC_MEM["Quản lý thành viên & Phân quyền"]
    UC_CAT["Quản lý Sản phẩm & SKU"]
    UC_POS["Bán tại quầy (POS) & Khách hàng"]
    UC_ORD["Duyệt/Hủy/Hoàn tất đơn & Thu tiền"]
    UC_INV["Nhập/Điều chỉnh kho, CSV & Sổ kho"]
    UC_RPT["Xem Báo cáo & Audit Trail"]
    UC_INT["Trí tuệ Vận hành & Trợ lý AI"]

    OWNER --> UC_MEM
    OWNER --> UC_CAT
    OWNER --> UC_POS
    OWNER --> UC_ORD
    OWNER --> UC_INV
    OWNER --> UC_RPT
    OWNER --> UC_INT

    MGR --> UC_CAT
    MGR --> UC_POS
    MGR --> UC_ORD
    MGR --> UC_INV
    MGR --> UC_RPT
    MGR --> UC_INT

    CASHIER --> UC_POS
    CASHIER --> UC_ORD
    CLERK --> UC_INV
    ACC --> UC_RPT
  end

  subgraph SHOP["Cửa hàng Trực tuyến (/shop)"]
    GUEST["Khách vãng lai"]
    BUYER["Khách đã đăng nhập"]
    UC_BROWSE["Xem danh mục & Tạo giỏ hàng"]
    UC_CHECKOUT["Đặt hàng (Chờ xác nhận) & Xem đơn mua"]

    GUEST --> UC_BROWSE
    BUYER --> UC_BROWSE
    BUYER --> UC_CHECKOUT
  end
```

### 3.2. Yêu cầu phi chức năng (Non-functional Requirements)
- **Bảo mật**: Trình duyệt không bao giờ ghi trực tiếp bảng giao dịch; mọi ghi nhận đi qua Edge Functions xác thực JWT + `store_memberships` và RPC. Dữ liệu cô lập theo `store_id` bằng RLS.
- **Toàn vẹn & Chống lỗi đồng thời**: Không cho phép `on_hand < 0`, `reserved < 0`, `reserved > on_hand`. Mọi giao dịch đều có `idempotency_key` chống trùng lặp.
- **Hiệu năng & Trải nghiệm**: Cache và đồng bộ trạng thái qua TanStack Query; xử lý nhập CSV theo batch song song (10 dòng/lần); phản hồi AI dạng streaming SSE không chặn giao diện.
- **Khả năng tương thích**: Giao diện Web SPA chạy tốt trên trình duyệt máy tính và thiết bị di động.

### 3.3. Thiết kế cơ sở dữ liệu (Database Design)

#### Sơ đồ Thực thể Liên kết (ERD)

```mermaid
erDiagram
  stores ||--o{ warehouses : "có nhiều"
  stores ||--o{ store_memberships : "phân quyền"
  stores ||--o{ customers : "quản lý"
  stores ||--o{ sales_orders : "phát sinh"
  stores ||--o{ audit_events : "ghi vết"

  products ||--o{ product_variants : "gồm các SKU"
  warehouses ||--o{ inventory_balances : "lưu tồn"
  product_variants ||--o{ inventory_balances : "theo dõi"
  warehouses ||--o{ inventory_ledger : "biến động"
  product_variants ||--o{ inventory_ledger : "ghi sổ"

  sales_orders ||--o{ sales_order_items : "chi tiết"
  product_variants ||--o{ sales_order_items : "thuộc đơn"
  sales_order_items ||--o| inventory_reservations : "giữ tồn"
  sales_orders ||--o{ payments : "thanh toán"
```

#### Mô tả các bảng dữ liệu chính

| Bảng | Khóa chính & Khóa ngoại | Các cột dữ liệu & Kiểu dữ liệu tiêu biểu |
|---|---|---|
| `stores` | PK `id` (`uuid`) | `code` (`text` unique), `name` (`text`), `is_active` (`bool`), `created_at` (`timestamptz`) |
| `warehouses` | PK `id` (`uuid`), FK `store_id` | `code` (`text`), `name` (`text`), `is_active` (`bool`), unique `(store_id, code)` |
| `store_memberships` | PK `(store_id, user_id)` | `role` (`text`), `permissions` (`text[]`), `is_active` (`bool`) |
| `products` | PK `id` (`uuid`) | `name` (`text`), `description` (`text`), `image_path` (`text`), `category` (`text`), `brand` (`text`), `is_active` (`bool`) |
| `product_variants` | PK `id` (`uuid`), FK `product_id` | `sku` (`text` unique), `variant_name` (`text`), `unit_price` (`numeric`), `unit` (`text`), `is_active` (`bool`) |
| `customers` | PK `id` (`uuid`), FK `store_id` | `name` (`text`), `phone` (`text`), `email` (`text`), `notes` (`text`), `shipping_address` (`text`) |
| `inventory_balances` | PK `(warehouse_id, variant_id)` | `on_hand` (`bigint >= 0`), `reserved` (`bigint >= 0`, `reserved <= on_hand`) |
| `sales_orders` | PK `id` (`uuid`), FK `store_id`, `warehouse_id`, `customer_id`, `created_by` | `order_number` (`text` unique), `sales_channel` (`'pos'\|'shop'`), `status` (`text`), `subtotal`/`discount_amount`/`tax_amount`/`total_amount` (`numeric`), `idempotency_key` (`text`) |
| `sales_order_items` | PK `id` (`uuid`), FK `order_id`, `variant_id` | `quantity` (`bigint > 0`), `unit_price` (`numeric`), `line_total` (`numeric` generated) |
| `inventory_reservations` | PK `id` (`uuid`), FK `order_id`, `order_item_id`, `warehouse_id`, `variant_id` | `quantity` (`bigint`), `status` (`'active'\|'released'\|'consumed'`) |
| `inventory_ledger` | PK `id` (`uuid`), FK `warehouse_id`, `variant_id` | `event_type` (`text`), `quantity_delta` (`bigint`), `reference_type`/`reference_id`, `idempotency_key` (`text` unique), `metadata` (`jsonb`) |
| `payments` | PK `id` (`uuid`), FK `order_id`, `received_by` | `provider` (`'manual'`), `amount` (`numeric`), `status` (`'succeeded'`), `payment_method` (`'cash'\|'bank_transfer'`), `idempotency_key` (`text` unique) |
| `audit_events` | PK `id` (`uuid`), FK `store_id`, `actor_id` | `entity_type`, `entity_id`, `action`, `source`, `state_before` (`jsonb`), `state_after` (`jsonb`), `reason`, `created_at` |

### 3.4. Thiết kế kiến trúc & Luồng hoạt động

#### Kiến trúc tổng thể 3 tầng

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
    EF5["ai-assistant (SSE + Gemini)"]
  end

  subgraph DB["Supabase PostgreSQL 17"]
    RLS["RLS Policies"]
    RPC["Transactional RPCs (PL/pgSQL)"]
    LEDGER["Append-only Ledger & Audit"]
  end

  POS --> TQ
  SHOP --> TQ
  TQ -- "Đọc dữ liệu" --> RLS
  TQ -- "Ghi nhạy cảm / AI" --> Edge
  Edge -- "Xác thực quyền & gọi" --> RPC
  RPC --> LEDGER
```

#### Activity Diagram: Vòng đời Đơn hàng & Giữ tồn kho

```mermaid
stateDiagram-v2
  [*] --> Draft: Khởi tạo giỏ hàng
  Draft --> Confirmed: Tạo đơn POS (giữ tồn reserved)
  Draft --> PendingConfirmation: Đặt đơn /shop (giữ tồn reserved)
  PendingConfirmation --> Confirmed: Cửa hàng duyệt đơn
  PendingConfirmation --> Cancelled: Hủy đơn (nhả reserved)
  Confirmed --> Fulfilled: Hoàn tất xuất kho (trừ on_hand & reserved, ghi ledger)
  Confirmed --> Cancelled: Hủy đơn (nhả reserved)
  Fulfilled --> [*]
  Cancelled --> [*]
```

#### Sequence Diagram 1: Luồng giao dịch Bán hàng / Kho an toàn

```mermaid
sequenceDiagram
  autonumber
  actor Staff as Thu ngân / Kho
  participant FE as React App
  participant EF as Edge Function (create-order / manage-operations)
  participant RPC as PostgreSQL RPC
  participant DB as Bảng tồn kho, Ledger & Audit

  Staff->>FE: Thao tác tạo đơn / nhập kho
  FE->>EF: Gửi request + Bearer JWT + idempotency_key
  EF->>EF: Xác thực JWT, kiểm tra store_memberships & validate payload
  EF->>RPC: Gọi thủ tục giao dịch (VD: create_and_reserve_order)
  RPC->>DB: Advisory lock + SELECT ... FOR UPDATE (theo thứ tự variant_id)
  DB-->>RPC: Xác nhận đủ tồn khả dụng
  RPC->>DB: Cập nhật balances, tạo reservation, ghi append-only ledger & audit_events
  RPC-->>EF: Trả kết quả thành công
  EF-->>FE: JSON 200 OK
  FE->>FE: TanStack Query invalidate cache & cập nhật UI
```

#### Sequence Diagram 2: Luồng hoạt động Trợ lý AI (`ai-assistant`)

```mermaid
sequenceDiagram
  autonumber
  actor User as Người dùng (Web)
  participant FE as React Hook (useAiAssistant)
  participant EF as Edge Function (ai-assistant)
  participant DB as PostgreSQL (RLS + RPCs)
  participant LLM as Gemini API (Streaming)

  User->>FE: Nhập câu hỏi + chọn Store/Warehouse
  FE->>EF: POST /functions/v1/ai-assistant (Bearer JWT)
  EF->>DB: Kiểm tra store_memberships & lưu tin nhắn user (ai_messages)

  loop Vòng lặp Tool Calling (Agentic Loop)
    EF->>LLM: streamGenerateContent (kèm lịch sử + 8 Tools)
    LLM-->>EF: Stream text (delta) hoặc yêu cầu gọi hàm (functionCall)
    alt Có functionCall
      EF-->>FE: SSE event: tool_start
      EF->>DB: Thực thi RPC / truy vấn bảng theo store_id, warehouse_id
      DB-->>EF: Trả kết quả JSON
    else Trả lời trực tiếp
      EF-->>FE: SSE event: delta (stream từng đoạn chữ)
    end
  end

  EF->>DB: Lưu câu trả lời & tool_calls_used vào ai_messages
  EF-->>FE: SSE event: done
  FE-->>User: Hiển thị câu trả lời theo thời gian thực
```

---

## CHƯƠNG 4: THỬ NGHIỆM VÀ KẾT QUẢ (IMPLEMENTATION AND EVALUATION)

### 4.1. Giao diện thực tế các chức năng chính
Hệ thống đã triển khai hoàn chỉnh 11 màn hình chức năng (quản trị nội bộ điều hướng state-driven tại `App.tsx` và kênh công khai `/shop`):
1. **Bán tại quầy (`PosView`)**: Tìm kiếm SKU, gợi ý sản phẩm bán chạy 90 ngày, giỏ hàng, thanh toán ban đầu. *(Chèn ảnh chụp màn hình POS tại đây)*
2. **Cửa hàng trực tuyến (`StorefrontPage`) & Hồ sơ (`ProfilePage`)**: Danh mục công khai `/shop`, đặt hàng sau khi đăng nhập và theo dõi trạng thái đơn mua. *(Chèn ảnh chụp màn hình `/shop` tại đây)*
3. **Quản lý Đơn hàng (`OrdersView`) & Kho hàng (`InventoryView`)**: Duyệt đơn online, thu tiền nhiều đợt, nhập/điều chỉnh kho có lý do, nhập lô CSV 200 dòng và sổ kho bất biến. *(Chèn ảnh chụp màn hình Đơn hàng / Kho tại đây)*
4. **Trí tuệ Vận hành (`IntelligenceView`) & Nhật ký sự kiện (`AuditTrailView`)**: 4 tab phân tích (*Copilot & Detective*, *Time Machine & Data Genealogy*, *Scenario Simulator*, *Inventory Firewall*), diff trạng thái Trước → Sau và cửa sổ **Trợ lý AI**. *(Chèn ảnh chụp màn hình Intelligence & Trợ lý AI tại đây)*

### 4.2. Kiểm thử hệ thống (Testing)
Hệ thống sử dụng 3 tầng kiểm thử:
1. **Kiểm tra kiểu dữ liệu & Lint**: `pnpm build` (`tsc -b && vite build`), `pnpm lint` (`oxlint`), và `deno check` cho các Edge Functions (`create-order`, `manage-operations`, `manage-members`, `storefront`).
2. **Kiểm thử tự động tầng Database (pgTAP)**: Tệp `supabase/tests/sales_mvp.sql` khai báo **`plan(47)`** (47 assertions) kiểm thử toàn diện nghiệp vụ bán hàng, giữ/nhả tồn, sổ kho bất biến, phân quyền RBAC, nhật ký kiểm toán và engine phân tích.

#### Bảng kịch bản kiểm thử tiêu biểu (Test Cases)

| Mã TC | Phân hệ | Kịch bản & Đầu vào | Kết quả mong đợi |
|---|---|---|---|
| **TC-01** | Bán hàng POS | Tạo đơn với `idempotency_key` trùng lặp 2 lần liên tiếp | Chỉ tạo 1 đơn duy nhất, không trừ tồn kho 2 lần |
| **TC-02** | Tồn kho | Đặt mua số lượng vượt quá tồn khả dụng (`on_hand - reserved`) | DB/RPC từ chối giao dịch, không cho phép tồn âm |
| **TC-03** | Đơn Online | Khách đặt đơn tại `/shop` → Cửa hàng bấm Hủy đơn | Tồn `reserved` được giải phóng (`released`) về lại tồn khả dụng |
| **TC-04** | Sổ kho & Audit | Thử chạy lệnh `UPDATE` hoặc `DELETE` trên `inventory_ledger` / `audit_events` | Trigger DB chặn đứng thao tác, đảm bảo tính bất biến |
| **TC-05** | Phân quyền | Chủ cửa hàng thử tự xóa quyền `owner` cuối cùng của cửa hàng | RPC chặn thao tác nhờ advisory lock, bảo vệ cửa hàng |
| **TC-06** | Nhập kho | Nhập hoặc điều chỉnh kho với ô lý do bỏ trống | Edge Function / RPC từ chối (bắt buộc 1–500 ký tự) |
| **TC-07** | Trợ lý AI | Hỏi *"Có sản phẩm nào sắp đứt hàng không?"* | AI gọi tool `detect_anomalies` (`tool_start`) và trả lời đúng dữ liệu kho |

---

## CHƯƠNG 5: KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN (CONCLUSION AND FUTURE WORK)

### 5.1. Kết quả đạt được
Đồ án đã giải quyết trọn vẹn các bài toán đặt ra ở Chương 1 và hoàn thành toàn bộ hệ thống từ giao diện đến cơ sở dữ liệu:
- **Hoàn thiện luồng đa kênh**: Kết nối thông suốt giữa bán hàng tại quầy (POS) và cửa hàng trực tuyến (`/shop`) trên cùng một nguồn tồn kho thống nhất.
- **Độ tin cậy dữ liệu cấp doanh nghiệp**: Đảm bảo *Single Source of Truth*, khóa chống tranh chấp (`SELECT ... FOR UPDATE`), chống trùng giao dịch (`idempotency_key`) và kiểm toán bất biến (`append-only`).
- **Điểm nhấn vượt trội**: Xây dựng thành công **Bộ 6 phân hệ Trí tuệ Vận hành** (*Audit Trail, Time Machine, Data Genealogy, Business Copilot, Inventory Detective, Scenario Simulator & Firewall*) cùng **Trợ lý AI** kết nối trực tiếp 8 Tools dữ liệu thật.

### 5.2. Hạn chế của đề tài
Nhìn nhận khách quan từ hiện trạng mã nguồn, hệ thống vẫn còn một số giới hạn cần cải thiện:
- **Danh mục dùng chung toàn hệ thống**: Bảng `products` và `product_variants` hiện chưa tách riêng theo `store_id`; giao diện `/shop` mặc định lấy cửa hàng và kho đầu tiên đang hoạt động.
- **Chưa tích hợp thanh toán tự động & vận chuyển**: Hiện mới hỗ trợ ghi nhận thu tiền thủ công (`cash`/`bank_transfer`), chưa kết nối cổng thanh toán trực tuyến/webhook và đơn vị vận chuyển bên thứ ba.
- **Chưa có quy trình đổi trả/hoàn tiền** và giao diện sửa/xóa đầy đủ cho hồ sơ khách hàng.
- **Giới hạn hiển thị danh sách**: Giao diện hiện giới hạn truy vấn tối đa 250 đơn hàng, 500 khách hàng và 100 dòng sổ kho mỗi lần tải để đảm bảo tốc độ phản hồi.

### 5.3. Hướng phát triển tương lai
1. **Tích hợp cổng thanh toán & Webhook**: Hoàn thiện luồng thanh toán tự động (VNPay, MoMo, VietQR) thông qua bảng `payment_webhook_events` đã thiết kế sẵn.
2. **Mở rộng chuỗi đa cửa hàng & Vận chuyển**: Tách danh mục/giá bán theo từng cửa hàng, bổ sung chuyển kho liên chi nhánh, theo dõi giao vận và quy trình đổi trả/hoàn tiền.
3. **Tối ưu hiệu năng dữ liệu lớn**: Triển khai phân trang phía máy chủ (server-side pagination) cho danh sách đơn hàng, khách hàng và sổ kho.
