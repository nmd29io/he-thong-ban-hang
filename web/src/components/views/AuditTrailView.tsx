import { useState, useMemo } from "react";
import {
  History,
  Search,
  Filter,
  User,
  Clock,
  ArrowRight,
  ShieldAlert,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  Truck,
  PlusCircle,
  RefreshCw,
  Coins,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { AuditEvent } from "../../lib/types";
import { formatMoney, formatDate } from "../../lib/utils";

type AuditTrailViewProps = {
  events: AuditEvent[];
  loading: boolean;
  onRefresh: () => void;
};

const actionLabels: Record<string, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  order_created: { label: "Tạo đơn hàng", color: "badge-blue", icon: PlusCircle },
  order_confirmed: { label: "Xác nhận đơn", color: "badge-green", icon: CheckCircle2 },
  order_fulfilled: { label: "Hoàn tất & Xuất kho", color: "badge-purple", icon: Truck },
  order_cancelled: { label: "Hủy đơn hàng", color: "badge-red", icon: XCircle },
  inventory_receipt: { label: "Nhập tồn kho", color: "badge-green", icon: PlusCircle },
  inventory_adjustment: { label: "Điều chỉnh tồn", color: "badge-amber", icon: RefreshCw },
  inventory_sale: { label: "Xuất kho bán hàng", color: "badge-blue", icon: Truck },
  payment_recorded: { label: "Ghi nhận thanh toán", color: "badge-emerald", icon: Coins },
  membership_created: { label: "Thêm thành viên", color: "badge-green", icon: User },
  membership_updated: { label: "Cập nhật phân quyền", color: "badge-amber", icon: ShieldAlert },
  membership_deactivated: { label: "Vô hiệu thành viên", color: "badge-red", icon: XCircle },
  product_created: { label: "Tạo sản phẩm mới", color: "badge-blue", icon: FileSpreadsheet },
};

const sourceLabels: Record<string, string> = {
  pos: "Bán tại quầy (POS)",
  shop: "Cửa hàng Online (Shop)",
  inventory: "Quản lý kho",
  members: "Quản trị thành viên",
  system: "Hệ thống tự động",
};

export function AuditTrailView({ events, loading, onRefresh }: AuditTrailViewProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedEntity, setSelectedEntity] = useState<string>("all");
  const [selectedAction, setSelectedAction] = useState<string>("all");
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  const stats = useMemo(() => {
    return {
      total: events.length,
      orders: events.filter((e) => e.entity_type === "order").length,
      inventory: events.filter((e) => e.entity_type === "inventory").length,
      membership: events.filter((e) => e.entity_type === "membership").length,
      payment: events.filter((e) => e.entity_type === "payment").length,
    };
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (selectedEntity !== "all" && e.entity_type !== selectedEntity) return false;
      if (selectedAction !== "all" && e.action !== selectedAction) return false;

      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();

      const actorMatch = e.actor_email?.toLowerCase().includes(term) ?? false;
      const reasonMatch = e.reason?.toLowerCase().includes(term) ?? false;
      const actionMatch = e.action.toLowerCase().includes(term);
      const idMatch = e.entity_id.toLowerCase().includes(term) || (e.reference_id?.toLowerCase().includes(term) ?? false);

      return actorMatch || reasonMatch || actionMatch || idMatch;
    });
  }, [events, selectedEntity, selectedAction, searchTerm]);

  function renderStateDiff(event: AuditEvent) {
    const before = event.state_before as Record<string, unknown> | null;
    const after = event.state_after as Record<string, unknown> | null;

    if (!before && !after) return null;

    // Custom formatting for common actions
    if (event.action.startsWith("order_")) {
      const beforeStatus = before?.status as string | undefined;
      const afterStatus = after?.status as string | undefined;
      return (
        <div className="diff-view">
          {beforeStatus && afterStatus && beforeStatus !== afterStatus ? (
            <div className="diff-row">
              <span className="diff-key">Trạng thái đơn:</span>
              <span className="diff-before">{beforeStatus}</span>
              <ArrowRight size={14} className="diff-arrow" />
              <span className="diff-after highlight">{afterStatus}</span>
            </div>
          ) : null}
          {after?.total_amount ? (
            <div className="diff-row">
              <span className="diff-key">Tổng tiền đơn:</span>
              <span className="diff-after">{formatMoney(Number(after.total_amount))}</span>
            </div>
          ) : null}
          {after?.items_count ? (
            <div className="diff-row">
              <span className="diff-key">Số loại mặt hàng:</span>
              <span className="diff-after">{String(after.items_count)}</span>
            </div>
          ) : null}
        </div>
      );
    }

    if (event.action.startsWith("inventory_")) {
      const beforeAvail = before?.available as number | undefined;
      const afterAvail = after?.available as number | undefined;
      const delta = (after?.on_hand as number | undefined ?? 0) - (before?.on_hand as number | undefined ?? 0);

      return (
        <div className="diff-view">
          {beforeAvail !== undefined && afterAvail !== undefined ? (
            <div className="diff-row">
              <span className="diff-key">Khả dụng:</span>
              <span className="diff-before">{beforeAvail}</span>
              <ArrowRight size={14} className="diff-arrow" />
              <span className="diff-after highlight">{afterAvail} ({delta > 0 ? `+${delta}` : delta})</span>
            </div>
          ) : null}
          {after?.on_hand !== undefined ? (
            <div className="diff-row">
              <span className="diff-key">Tồn thực tế (on_hand):</span>
              <span className="diff-before">{before?.on_hand !== undefined ? String(before.on_hand) : "—"}</span>
              <ArrowRight size={14} className="diff-arrow" />
              <span className="diff-after">{String(after.on_hand)}</span>
            </div>
          ) : null}
          {after?.reserved !== undefined ? (
            <div className="diff-row">
              <span className="diff-key">Đang giữ (reserved):</span>
              <span className="diff-after">{String(after.reserved)}</span>
            </div>
          ) : null}
        </div>
      );
    }

    if (event.action === "payment_recorded") {
      const amount = after?.amount as number | undefined;
      const totalPaid = after?.total_paid as number | undefined;
      const remaining = after?.remaining_balance as number | undefined;
      const method = (after?.payment_method as string | undefined) === "bank_transfer" ? "Chuyển khoản" : "Tiền mặt";

      return (
        <div className="diff-view">
          {amount !== undefined ? (
            <div className="diff-row">
              <span className="diff-key">Số tiền vừa thu:</span>
              <span className="diff-after highlight">{formatMoney(amount)} ({method})</span>
            </div>
          ) : null}
          {totalPaid !== undefined ? (
            <div className="diff-row">
              <span className="diff-key">Tổng đã thu:</span>
              <span className="diff-after">{formatMoney(totalPaid)}</span>
              {remaining !== undefined && remaining > 0 ? (
                <span className="diff-sub"> (Còn thiếu: {formatMoney(remaining)})</span>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    }

    if (event.action.startsWith("membership_")) {
      const beforeRole = before?.role as string | undefined;
      const afterRole = after?.role as string | undefined;
      const permissions = after?.permissions as string[] | undefined;

      return (
        <div className="diff-view">
          {beforeRole && afterRole && beforeRole !== afterRole ? (
            <div className="diff-row">
              <span className="diff-key">Vai trò:</span>
              <span className="diff-before">{beforeRole}</span>
              <ArrowRight size={14} className="diff-arrow" />
              <span className="diff-after highlight">{afterRole}</span>
            </div>
          ) : (
            <div className="diff-row">
              <span className="diff-key">Vai trò:</span>
              <span className="diff-after">{afterRole ?? "—"}</span>
            </div>
          )}
          {permissions && (
            <div className="diff-row">
              <span className="diff-key">Số quyền được cấp:</span>
              <span className="diff-after">{permissions.length} quyền</span>
            </div>
          )}
        </div>
      );
    }

    return null;
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h2>Nhật ký sự kiện & Truy nguyên</h2>
          <p className="subtitle">
            Hệ thống event log thống nhất, chống sửa xóa (append-only) ghi lại toàn bộ hành trình đơn hàng, biến động kho và phân quyền.
          </p>
        </div>
        <button
          className="button audit-refresh-button"
          onClick={onRefresh}
          disabled={loading}
          type="button"
        >
          <RefreshCw size={16} className={loading ? "spin" : ""} />
          Tải lại nhật ký
        </button>
      </div>

      {/* Metric Cards */}
      <div className="stats-grid audit-stats-grid">
        <div className="stat-card">
          <div className="stat-icon stat-blue"><History size={20} /></div>
          <div>
            <div className="stat-value">{stats.total}</div>
            <div className="stat-label">Tổng sự kiện ghi nhận</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-green"><CheckCircle2 size={20} /></div>
          <div>
            <div className="stat-value">{stats.orders}</div>
            <div className="stat-label">Thao tác đơn hàng</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-purple"><FileSpreadsheet size={20} /></div>
          <div>
            <div className="stat-value">{stats.inventory}</div>
            <div className="stat-label">Biến động tồn kho</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon stat-amber"><ShieldAlert size={20} /></div>
          <div>
            <div className="stat-value">{stats.membership}</div>
            <div className="stat-label">Thay đổi phân quyền</div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card filter-card">
        <div className="filter-controls">
          <div className="search-box">
            <Search size={18} />
            <input
              type="text"
              placeholder="Tìm theo người thực hiện, lý do, mã đơn/phiếu..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="select-group">
            <Filter size={16} />
            <select
              value={selectedEntity}
              onChange={(e) => setSelectedEntity(e.target.value)}
            >
              <option value="all">Tất cả phân hệ</option>
              <option value="order">Đơn hàng (Orders)</option>
              <option value="inventory">Tồn kho (Inventory)</option>
              <option value="payment">Thanh toán (Payments)</option>
              <option value="membership">Phân quyền (Memberships)</option>
              <option value="product">Sản phẩm (Catalog)</option>
            </select>

            <select
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
            >
              <option value="all">Tất cả hành động</option>
              <option value="order_created">Tạo đơn hàng</option>
              <option value="order_confirmed">Xác nhận đơn</option>
              <option value="order_fulfilled">Hoàn tất & Xuất kho</option>
              <option value="order_cancelled">Hủy đơn hàng</option>
              <option value="inventory_receipt">Nhập kho</option>
              <option value="inventory_adjustment">Điều chỉnh kho</option>
              <option value="inventory_sale">Xuất kho bán hàng</option>
              <option value="payment_recorded">Thanh toán</option>
              <option value="membership_updated">Cập nhật quyền</option>
            </select>
          </div>
        </div>
      </div>

      {/* Events List */}
      <div className="card events-list-card">
        {loading && events.length === 0 ? (
          <div className="empty-state">
            <p>Đang tải nhật ký sự kiện...</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="empty-state">
            <History size={36} />
            <p>Không có sự kiện nào khớp với điều kiện tìm kiếm.</p>
          </div>
        ) : (
          <div className="audit-timeline">
            {filteredEvents.map((event) => {
              const actionMeta = actionLabels[event.action] ?? {
                label: event.action,
                color: "badge-gray",
                icon: CheckCircle2,
              };
              const ActionIcon = actionMeta.icon;
              const isExpanded = expandedEventId === event.id;

              return (
                <div key={event.id} className="audit-timeline-item">
                  <div className="audit-timeline-left">
                    <div className={`action-circle ${actionMeta.color}`}>
                      <ActionIcon size={16} />
                    </div>
                  </div>

                  <div className="audit-timeline-content card">
                    <div className="audit-item-header">
                      <div className="audit-badges">
                        <span className={`badge ${actionMeta.color}`}>
                          {actionMeta.label}
                        </span>
                        <span className="badge badge-source">
                          {sourceLabels[event.source] ?? event.source}
                        </span>
                      </div>
                      <div className="audit-time">
                        <Clock size={14} />
                        <span>{formatDate(event.created_at)}</span>
                      </div>
                    </div>

                    <div className="audit-item-actor">
                      <User size={15} />
                      <strong>Thực hiện bởi:</strong>
                      <span>{event.actor_email ?? (event.actor_id ? `Tài khoản ${event.actor_id.slice(0, 8)}...` : "Hệ thống / Ẩn danh")}</span>
                    </div>

                    {event.reason && (
                      <div className="audit-item-reason">
                        <strong>Lý do / Căn cứ:</strong> {event.reason}
                      </div>
                    )}

                    {/* Diff Before -> After */}
                    {renderStateDiff(event)}

                    {/* Expand/Collapse JSON payload */}
                    <div className="audit-item-footer">
                      <button
                        type="button"
                        className="text-button toggle-raw-btn"
                        onClick={() => setExpandedEventId(isExpanded ? null : event.id)}
                      >
                        {isExpanded ? (
                          <>Thu gọn dữ liệu thô <ChevronUp size={14} /></>
                        ) : (
                          <>Xem chi tiết snapshot dữ liệu <ChevronDown size={14} /></>
                        )}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="audit-raw-json">
                        <div className="raw-col">
                          <strong>Trạng thái trước (State Before):</strong>
                          <pre>{JSON.stringify(event.state_before, null, 2) ?? "null"}</pre>
                        </div>
                        <div className="raw-col">
                          <strong>Trạng thái sau (State After):</strong>
                          <pre>{JSON.stringify(event.state_after, null, 2) ?? "null"}</pre>
                        </div>
                        <div className="raw-col">
                          <strong>Metadata & Reference:</strong>
                          <pre>{JSON.stringify({
                            entity_type: event.entity_type,
                            entity_id: event.entity_id,
                            reference_type: event.reference_type,
                            reference_id: event.reference_id,
                            metadata: event.metadata,
                          }, null, 2)}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
