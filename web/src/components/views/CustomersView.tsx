import { Download, FileUp, LoaderCircle, UserRound } from "lucide-react";
import { FormField } from "../FormField";
import type { Customer, Order } from "../../lib/types";
import { formatMoney } from "../../lib/utils";
import type { UseFormReturn } from "react-hook-form";
import { useRef } from "react";
import { downloadCsv } from "../../lib/csv";

type CustomerFormData = {
  customerName: string;
  customerPhone: string;
};

type CustomersViewProps = {
  customers: Customer[];
  orders: Order[];
  loading: boolean;
  canManageCustomers: boolean;
  canReadOrders: boolean;
  customerImportBusy: boolean;
  form: UseFormReturn<CustomerFormData>;
  handleCreateCustomer: (data: CustomerFormData) => void;
  handleImportCustomers: (file: File) => void;
};

export function CustomersView({
  customers,
  orders,
  canManageCustomers,
  canReadOrders,
  customerImportBusy,
  form,
  handleCreateCustomer,
  handleImportCustomers,
}: CustomersViewProps) {
  const { register, handleSubmit } = form;
  const importFileRef = useRef<HTMLInputElement>(null);

  return (
    <>
      {canManageCustomers && <section className="panel data-panel">
        <div className="panel-heading">
          <div><h2>Thêm khách hàng</h2><p>Lưu hồ sơ cơ bản và tra cứu đơn mua</p></div>
        </div>
        <form className="data-form form-grid two-columns" onSubmit={(e) => void handleSubmit(handleCreateCustomer)(e)}>
          <FormField label="Tên khách hàng">
            <input required maxLength={160} {...register("customerName")} />
          </FormField>
          <FormField label="Số điện thoại">
            <input type="tel" maxLength={32} {...register("customerPhone")} />
          </FormField>
          <button className="button button-primary" type="submit"><UserRound size={16} /> Thêm khách hàng</button>
        </form>
      </section>}
      <section className="panel data-panel">
        <div className="panel-heading">
          <div>
            <h2>Khách hàng</h2>
            <p>{canManageCustomers
              ? `${customers.length} hồ sơ cửa hàng · CSV cần cột name; chỉ tạo khách hàng mới`
              : `${customers.length} hồ sơ cửa hàng`}</p>
          </div>
          <div className="csv-actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => downloadCsv(
                "khach-hang.csv",
                ["name", "phone", "email", "shipping_address", "notes"],
                customers.map((customer) => [
                  customer.name,
                  customer.phone ?? "",
                  customer.email ?? "",
                  customer.shipping_address ?? "",
                  customer.notes ?? "",
                ]),
              )}
            >
              <Download size={15} /> Xuất CSV
            </button>
            {canManageCustomers && <>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => downloadCsv(
                  "mau-khach-hang.csv",
                  ["name", "phone", "email", "shipping_address", "notes"],
                  [],
                )}
              >
                <Download size={15} /> Tải mẫu
              </button>
              <button
                className="button button-secondary"
                type="button"
                disabled={customerImportBusy}
                onClick={() => importFileRef.current?.click()}
              >
                {customerImportBusy ? <LoaderCircle className="spin" size={15} /> : <FileUp size={15} />}
                {customerImportBusy ? "Đang nhập..." : "Nhập CSV"}
              </button>
              <input
                ref={importFileRef}
                className="visually-hidden"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) handleImportCustomers(file);
                }}
              />
            </>}
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Khách hàng</th><th>Điện thoại</th><th>Địa chỉ giao hàng</th><th>Đơn mua gần đây</th><th>Tổng chi tiêu trong danh sách</th></tr>
            </thead>
            <tbody>
              {customers.map((customer) => {
                const customerOrders = orders.filter(
                  (order) => order.customer_id === customer.id && order.status !== "cancelled",
                );
                const customerSales = customerOrders.filter(
                  (order) => order.status === "confirmed" || order.status === "fulfilled",
                );
                return (
                  <tr key={customer.id}>
                    <td>{customer.name}</td>
                    <td>{customer.phone ?? "—"}</td>
                    <td>{customer.shipping_address ?? "—"}</td>
                    <td>{canReadOrders ? customerOrders.length : "—"}</td>
                    <td>{canReadOrders ? formatMoney(customerSales.reduce((sum, order) => sum + Number(order.total_amount), 0)) : "—"}</td>
                  </tr>
                );
              })}
              {customers.length === 0 && (
                <tr><td colSpan={5} className="table-empty">Chưa có khách hàng.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
