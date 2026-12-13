import { X } from "lucide-react";
import { useState } from "react";
import { ConfirmActionDialog } from "../ConfirmActionDialog";
import { FormField } from "../FormField";
import type { Customer, Order, Payment } from "../../lib/types";
import { formatDate, formatMoney } from "../../lib/utils";
import { orderStatusNames } from "../../lib/types";

type OrdersViewProps = {
  orders: Order[];
  customers: Customer[];
  payments: Payment[];
  paymentsByOrder: Map<string, number>;
  customerById: Map<string, string | null>;
  loading: boolean;
  refreshing: boolean;
  canManageOrders: boolean;
  canManagePayments: boolean;
  canViewPayments: boolean;
  paymentOrderId: string;
  setPaymentOrderId: (id: string) => void;
  paymentAmount: string;
  setPaymentAmount: (v: string) => void;
  paymentMethod: string;
  setPaymentMethod: (v: string) => void;
  handleRecordPayment: (event: React.FormEvent<HTMLFormElement>) => void;
  completeOrder: (order: Order) => Promise<void>;
  confirmOrder: (order: Order) => void;
  cancelOrder: (order: Order) => Promise<void>;
  setError: (error: string) => void;
};

export function OrdersView({
  orders,
  loading,
  refreshing,
  canManageOrders,
  canManagePayments,
  canViewPayments,
  paymentsByOrder,
  customerById,
  paymentOrderId,
  setPaymentOrderId,
  paymentAmount,
  setPaymentAmount,
  paymentMethod,
  setPaymentMethod,
  handleRecordPayment,
  completeOrder,
  confirmOrder,
  cancelOrder,
  setError,
}: OrdersViewProps) {
  const paymentOrder = orders.find((order) => order.id === paymentOrderId);
  const [pendingOrderAction, setPendingOrderAction] = useState<{
    order: Order;
    action: "complete" | "cancel";
  } | null>(null);
  const [orderActionBusy, setOrderActionBusy] = useState(false);

  function closePaymentDialog() {
    setPaymentOrderId("");
    setPaymentAmount("");
    setError("");
  }

  function closeOrderActionDialog() {
    if (!orderActionBusy) setPendingOrderAction(null);
  }

  async function confirmOrderAction() {
    if (!pendingOrderAction || orderActionBusy) return;
    setOrderActionBusy(true);
    try {
      if (pendingOrderAction.action === "complete") {
        await completeOrder(pendingOrderAction.order);
      } else {
        await cancelOrder(pendingOrderAction.order);
      }
      setPendingOrderAction(null);
    } finally {
      setOrderActionBusy(false);
    }
  }

  return (
    <section className="panel data-panel">
      <div className="panel-heading">
        <div><h2>Lịch sử đơn hàng</h2><p>Hiển thị tối đa 250 đơn gần nhất của cửa hàng</p></div>
        <span className="subtle-count" aria-live="polite">{refreshing ? "Đang cập nhật…" : orders.length + " đơn"}</span>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Mã đơn</th><th>Khách hàng</th><th>Trạng thái</th>
              <th>Tổng tiền</th><th>Đã thu</th><th>Thời gian</th><th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const paid = paymentsByOrder.get(order.id) ?? 0;
              return (
                <tr key={order.id}>
                  <td className="order-number">{order.order_number}</td>
                  <td>{order.customer_id ? customerById.get(order.customer_id) ?? "Khách hàng" : "Khách lẻ"}</td>
                  <td><span className={`status status-${order.status}`}>{orderStatusNames[order.status] ?? order.status}</span></td>
                  <td className="amount">{formatMoney(Number(order.total_amount), order.currency)}</td>
                  <td>{canViewPayments ? formatMoney(paid, order.currency) : "—"}</td>
                  <td>{formatDate(order.created_at)}</td>
                  <td className="table-actions">
                    <div className="table-action-buttons">
                      {order.status === "pending_confirmation" && canManageOrders && (
                        <>
                          <button className="text-button" onClick={() => confirmOrder(order)}>Xác nhận</button>
                          <button className="text-button danger-text" onClick={() => setPendingOrderAction({ order, action: "cancel" })}>Hủy</button>
                        </>
                      )}
                      {order.status === "confirmed" && (canManageOrders || canManagePayments) && (
                        <>
                          {canManagePayments && <button className="text-button" onClick={() => { setPaymentOrderId(order.id); setPaymentAmount(""); setError(""); }}>Thu tiền</button>}
                          {canManageOrders && <button className="text-button" onClick={() => setPendingOrderAction({ order, action: "complete" })}>Hoàn tất</button>}
                          {canManageOrders && <button className="text-button danger-text" onClick={() => setPendingOrderAction({ order, action: "cancel" })}>Hủy</button>}
                        </>
                      )}
                      {order.status === "fulfilled" && canManagePayments && paid < Number(order.total_amount) && (
                        <button className="text-button" onClick={() => { setPaymentOrderId(order.id); setPaymentAmount(""); }}>Thu tiền</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!loading && orders.length === 0 && (
              <tr><td colSpan={7} className="table-empty">Chưa có đơn hàng.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {paymentOrderId && canManagePayments && (
        <div
          className="payment-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePaymentDialog();
          }}
        >
          <form
            className="payment-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-dialog-title"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                closePaymentDialog();
              }
            }}
            onSubmit={(event) => void handleRecordPayment(event)}
          >
            <div className="payment-dialog-header">
              <div>
                <p className="payment-dialog-eyebrow">THANH TOÁN ĐƠN HÀNG</p>
                <h2 id="payment-dialog-title">Ghi nhận thanh toán</h2>
              </div>
              <button
                className="payment-dialog-close"
                type="button"
                aria-label="Đóng cửa sổ thanh toán"
                onClick={closePaymentDialog}
              >
                <X size={18} />
              </button>
            </div>
            {paymentOrder && (
              <p className="payment-dialog-order">
                Đơn {paymentOrder.order_number} · Còn thiếu{" "}
                {formatMoney(
                  Math.max(
                    0,
                    Number(paymentOrder.total_amount) - (paymentsByOrder.get(paymentOrder.id) ?? 0),
                  ),
                  paymentOrder.currency,
                )}
              </p>
            )}
            <FormField label="Số tiền">
              <input
                autoFocus
                type="number"
                min="1"
                step="1"
                required
                value={paymentAmount}
                onChange={(event) => setPaymentAmount(event.target.value)}
              />
            </FormField>
            <FormField label="Hình thức">
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                <option value="cash">Tiền mặt</option>
                <option value="bank_transfer">Chuyển khoản</option>
              </select>
            </FormField>
            <div className="payment-dialog-actions">
              <button className="button button-secondary" type="button" onClick={closePaymentDialog}>
                Đóng
              </button>
              <button className="button button-primary" type="submit">Lưu thanh toán</button>
            </div>
          </form>
        </div>
      )}
      {pendingOrderAction && (
        <ConfirmActionDialog
          title={pendingOrderAction.action === "cancel" ? "Hủy đơn hàng" : "Hoàn tất đơn hàng"}
          summary={`${pendingOrderAction.order.order_number} · ${formatMoney(Number(pendingOrderAction.order.total_amount), pendingOrderAction.order.currency)}`}
          description={pendingOrderAction.action === "cancel"
            ? "Đơn sẽ chuyển sang trạng thái đã hủy và lượng hàng đang giữ sẽ được giải phóng."
            : "Đơn sẽ được hoàn tất và số lượng hàng đã giữ sẽ được xuất khỏi tồn kho."}
          confirmLabel={pendingOrderAction.action === "cancel" ? "Xác nhận hủy đơn" : "Xác nhận hoàn tất"}
          busyLabel={pendingOrderAction.action === "cancel" ? "Đang hủy đơn..." : "Đang hoàn tất..."}
          tone={pendingOrderAction.action === "cancel" ? "danger" : "primary"}
          busy={orderActionBusy}
          onConfirm={() => void confirmOrderAction()}
          onClose={closeOrderActionDialog}
        />
      )}
    </section>
  );
}
