import { useState } from "react";
import {
  Sparkles,
  History,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  Play,
  CheckCircle2,
  Clock,
  Boxes,
  HelpCircle,
} from "lucide-react";
import type { CatalogItem } from "../../lib/types";
import { useIntelligence } from "../../hooks/useIntelligence";
import { formatMoney, formatDate } from "../../lib/utils";
import { ConfirmActionDialog } from "../ConfirmActionDialog";

type IntelligenceViewProps = {
  catalog: CatalogItem[];
  intelligence: ReturnType<typeof useIntelligence>;
  loading?: boolean;
};

export function IntelligenceView({
  catalog,
  intelligence,
}: IntelligenceViewProps) {
  const [activeTab, setActiveTab] = useState<"copilot" | "timemachine" | "simulator" | "firewall">("copilot");
  const [pendingZombieOrder, setPendingZombieOrder] = useState<{ id: string; number: string } | null>(null);

  async function confirmZombieRelease() {
    if (!pendingZombieOrder || intelligence.firewallBusy) return;
    await intelligence.releaseZombieReservation(pendingZombieOrder.id);
    setPendingZombieOrder(null);
  }

  return (
    <div className="view-container">
      {/* Header */}
      <div className="view-header">
        <div>
          <h2>Trung tâm Trợ lý Vận hành (Operations Assistant)</h2>
          <p className="subtitle">
            Hệ thống cố vấn rà soát rủi ro tồn kho, truy nguyên phả hệ, du hành thời gian và mô phỏng kịch bản có căn cứ dữ liệu thực tế.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="intelligence-tabs">
        <button
          type="button"
          className={`intel-tab-btn ${activeTab === "copilot" ? "active" : ""}`}
          onClick={() => setActiveTab("copilot")}
        >
          <Sparkles size={16} />
          <span>Copilot & Thám tử rủi ro</span>
          {intelligence.anomalies.length > 0 && (
            <span className="tab-pill alert">{intelligence.anomalies.length}</span>
          )}
        </button>

        <button
          type="button"
          className={`intel-tab-btn ${activeTab === "timemachine" ? "active" : ""}`}
          onClick={() => setActiveTab("timemachine")}
        >
          <History size={17} />
          Time Machine & Phả hệ dữ liệu (Genealogy)
        </button>

        <button
          type="button"
          className={`intel-tab-btn ${activeTab === "simulator" ? "active" : ""}`}
          onClick={() => setActiveTab("simulator")}
        >
          <TrendingUp size={16} />
          <span>Mô phỏng (Simulator)</span>
        </button>

        <button
          type="button"
          className={`intel-tab-btn ${activeTab === "firewall" ? "active" : ""}`}
          onClick={() => setActiveTab("firewall")}
        >
          <ShieldCheck size={16} />
          <span>Tường lửa (Firewall)</span>
        </button>
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 1: COPILOT & INVENTORY DETECTIVE                                */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "copilot" && (
        <div className="intel-content">
          {/* Section A: Inventory Detective Alerts */}
          <div className="intel-section">
            <div className="section-title-row">
              <div className="title-with-icon">
                <AlertTriangle size={20} className="text-amber" />
                <h3>Inventory Detective (Thám tử phát hiện rủi ro)</h3>
              </div>
              <button
                type="button"
                className="button intel-refresh-button"
                onClick={() => void intelligence.fetchAnomalies()}
                disabled={intelligence.loadingAnomalies}
              >
                Quét lại rủi ro
              </button>
            </div>

            {intelligence.loadingAnomalies ? (
              <div className="loading-box">Đang rà soát và phân tích rủi ro kho...</div>
            ) : intelligence.anomalies.length === 0 ? (
              <div className="empty-alert-box">
                <CheckCircle2 size={24} className="text-green" />
                <div>
                  <strong>Kho an toàn tuyệt đối</strong>
                  <p>Không phát hiện zombie reservations, không có hao hụt bất thường, không có SKU sắp đứt hàng.</p>
                </div>
              </div>
            ) : (
              <div className="anomalies-grid">
                {intelligence.anomalies.map((anomaly) => {
                  const meta = anomaly.metadata as Record<string, unknown>;
                  const isZombie = anomaly.anomaly_type === "zombie_reservation";
                  const orderNumber = String(meta.order_number ?? "");

                  return (
                    <div key={anomaly.anomaly_id} className={`anomaly-card ${anomaly.severity}`}>
                      <div className="anomaly-header">
                        <span className={`severity-badge ${anomaly.severity}`}>
                          {anomaly.severity === "critical" ? "Nghiêm trọng" : "Cảnh báo"}
                        </span>
                        <strong>
                          {isZombie ? `Đơn ${orderNumber} đang giữ tồn kho` : anomaly.title}
                        </strong>
                      </div>
                      {isZombie ? (
                        <div className="anomaly-facts">
                          <span>SKU <strong>{String(meta.sku ?? "—")}</strong></span>
                          <span>Giữ <strong>{String(meta.quantity ?? 0)} cái</strong></span>
                          <span><strong>{String(meta.days_held ?? 0)} ngày</strong></span>
                        </div>
                      ) : (
                        <p className="anomaly-desc">{anomaly.description}</p>
                      )}

                      <div className="anomaly-action-box">
                        <div className="action-advice">
                          <strong>Khuyến nghị xử lý:</strong> {anomaly.suggested_action}
                        </div>

                        {Boolean(isZombie && meta?.order_id) && (
                          <button
                            type="button"
                            className="button button-danger firewall-btn"
                            disabled={intelligence.firewallBusy}
                            onClick={() => setPendingZombieOrder({
                              id: String(meta.order_id),
                              number: orderNumber,
                            })}
                          >
                            Hủy đơn & giải phóng tồn
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section B: Business Copilot Recommendations */}
          <div className="intel-section">
            <div className="section-title-row">
              <div className="title-with-icon">
                <Sparkles size={20} className="text-purple" />
                <h3>Business Copilot (Khuyến nghị kinh doanh có căn cứ)</h3>
              </div>
              <button
                type="button"
                className="button intel-refresh-button"
                onClick={() => void intelligence.fetchCopilotInsights()}
                disabled={intelligence.loadingCopilot}
              >
                Cập nhật khuyến nghị
              </button>
            </div>

            {intelligence.loadingCopilot ? (
              <div className="loading-box">Đang phân tích vận tốc bán hàng và tính toán khuyến nghị...</div>
            ) : intelligence.copilotInsights.length === 0 ? (
              <div className="empty-alert-box">
                <CheckCircle2 size={24} className="text-green" />
                <div>
                  <strong>Chỉ số kinh doanh ổn định</strong>
                  <p>Không có tồn kho chết lâu ngày và chưa có mặt hàng nào cần đặt gấp.</p>
                </div>
              </div>
            ) : (
              <div className="copilot-grid">
                {intelligence.copilotInsights.map((insight, idx) => {
                  return (
                    <div key={idx} className={`copilot-card priority-${insight.priority}`}>
                      <div className="copilot-card-header">
                        <span className={`category-badge ${insight.category}`}>
                          {insight.category === "reorder"
                            ? "Đề xuất nhập hàng"
                            : insight.category === "dead_stock"
                            ? "Xử lý hàng đọng"
                            : "Thu hồi công nợ"}
                        </span>
                        <span className="priority-tag">Ưu tiên {insight.priority}</span>
                      </div>
                      <h4>{insight.title}</h4>
                      <div className="copilot-metrics">
                        <strong>Dữ liệu căn cứ:</strong> {insight.metrics}
                      </div>
                      <div className="copilot-action">
                        <strong>Hành động đề xuất:</strong> {insight.recommended_action}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 2: TIME MACHINE & DATA GENEALOGY                                */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "timemachine" && (
        <div className="intel-content">
          {/* Section 1: Time Machine */}
          <div className="intel-section">
            <div className="section-title-row">
              <div className="title-with-icon">
                <History size={20} className="text-blue" />
                <h3>Time Machine: Phục dựng tồn kho tại mốc thời gian quá khứ</h3>
              </div>
            </div>
            <p className="section-help">
              Toán học hóa việc phục dựng tồn kho: Tua ngược các giao dịch trong sổ kho `inventory_ledger` để tái hiện chính xác số lượng tồn kho và giá trị kho tại bất kỳ thời điểm nào.
            </p>

            <div className="timemachine-controls card">
              <div className="timemachine-input-group">
                <label htmlFor="asOfInput">
                  <Clock size={16} /> Chọn thời điểm cần phục dựng:
                </label>
                <input
                  id="asOfInput"
                  type="datetime-local"
                  value={intelligence.asOfDate}
                  onChange={(e) => intelligence.setAsOfDate(e.target.value)}
                />
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => void intelligence.fetchInventoryAsOf()}
                  disabled={intelligence.loadingAsOf}
                >
                  <Play size={15} />
                  {intelligence.loadingAsOf ? "Đang phục dựng..." : "Phục dựng kho quá khứ"}
                </button>
              </div>

              {/* Quick shortcut buttons */}
              <div className="quick-time-buttons">
                <span className="quick-label">Mốc nhanh:</span>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() - 1);
                    intelligence.setAsOfDate(d.toISOString().slice(0, 16));
                    void intelligence.fetchInventoryAsOf(d.toISOString().slice(0, 16));
                  }}
                >
                  24h trước
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() - 7);
                    intelligence.setAsOfDate(d.toISOString().slice(0, 16));
                    void intelligence.fetchInventoryAsOf(d.toISOString().slice(0, 16));
                  }}
                >
                  7 ngày trước
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() - 30);
                    intelligence.setAsOfDate(d.toISOString().slice(0, 16));
                    void intelligence.fetchInventoryAsOf(d.toISOString().slice(0, 16));
                  }}
                >
                  30 ngày trước
                </button>
              </div>
            </div>

            {/* Time Machine Results Table */}
            {intelligence.historicalInventory.length > 0 && (
              <div className="card table-card">
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Sản phẩm / SKU</th>
                        <th className="text-right">Tồn hiện tại</th>
                        <th className="text-right">Tồn tại mốc đã chọn</th>
                        <th className="text-right">Chênh lệch</th>
                        <th className="text-right">Giá trị kho quá khứ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {intelligence.historicalInventory.map((item) => (
                        <tr key={item.variant_id}>
                          <td>
                            <strong>{item.product_name}</strong>
                            <div className="subtle-sku">{item.sku} {item.variant_name && `• ${item.variant_name}`}</div>
                          </td>
                          <td className="text-right">{item.current_on_hand}</td>
                          <td className="text-right highlight-blue">
                            <strong>{item.historical_on_hand}</strong>
                          </td>
                          <td className="text-right">
                            <span className={item.difference > 0 ? "diff-positive" : item.difference < 0 ? "diff-negative" : ""}>
                              {item.difference > 0 ? `-${item.difference}` : item.difference < 0 ? `+${Math.abs(item.difference)}` : "0"}
                            </span>
                          </td>
                          <td className="text-right">{formatMoney(Number(item.historical_value))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Data Genealogy */}
          <div className="intel-section">
            <div className="section-title-row">
              <div className="title-with-icon">
                <HelpCircle size={20} className="text-purple" />
                <h3>Data Genealogy: Truy nguyên căn nguyên số liệu tồn kho (Why?)</h3>
              </div>
            </div>
            <p className="section-help">
              Chọn bất kỳ SKU nào để bóc tách toàn bộ phả hệ nhân quả: Tại sao tồn kho hiện tại lại bằng con số đó? (Bao nhiêu do nhập NCC, bao nhiêu đã xuất bán, kiểm kê sai lệch bao nhiêu, bao nhiêu đang bị giam giữ).
            </p>

            <div className="genealogy-selector card">
              <label htmlFor="variantSelect">Chọn SKU cần truy nguyên phả hệ:</label>
              <select
                id="variantSelect"
                value={intelligence.selectedVariantId ?? ""}
                onChange={(e) => void intelligence.fetchGenealogy(e.target.value)}
              >
                <option value="">-- Chọn sản phẩm & SKU --</option>
                {catalog.map((item) => (
                  <option key={item.variantId} value={item.variantId}>
                    {item.productName} ({item.sku}) — Tồn: {item.onHand} (Khả dụng: {item.available})
                  </option>
                ))}
              </select>
            </div>

            {intelligence.loadingGenealogy ? (
              <div className="loading-box">Đang truy ngược toàn bộ phả hệ giao dịch...</div>
            ) : intelligence.genealogy ? (
              <div className="genealogy-result card">
                <div className="genealogy-summary-banner">
                  <p>{intelligence.genealogy.root_cause_summary}</p>
                </div>

                <div className="genealogy-breakdown-grid">
                  <div className="breakdown-card green">
                    <span className="breakdown-label">Tổng nhập NCC</span>
                    <strong className="breakdown-val">+{intelligence.genealogy.total_received}</strong>
                  </div>
                  <div className="breakdown-card blue">
                    <span className="breakdown-label">Đã xuất bán</span>
                    <strong className="breakdown-val">-{intelligence.genealogy.total_sold}</strong>
                  </div>
                  <div className="breakdown-card amber">
                    <span className="breakdown-label">Kiểm kê / Điều chỉnh</span>
                    <strong className="breakdown-val">
                      {intelligence.genealogy.total_adjusted >= 0 ? `+${intelligence.genealogy.total_adjusted}` : intelligence.genealogy.total_adjusted}
                    </strong>
                  </div>
                  <div className="breakdown-card purple">
                    <span className="breakdown-label">Đang bị giữ chỗ</span>
                    <strong className="breakdown-val">{intelligence.genealogy.active_reserved_qty}</strong>
                    <span className="breakdown-sub">({intelligence.genealogy.active_reservations_count} đơn hàng)</span>
                  </div>
                </div>

                {/* Timeline */}
                <h4 className="genealogy-timeline-title">Lịch sử các biến động sổ kho gần nhất (Ledger Events):</h4>
                <div className="genealogy-timeline-list">
                  {Array.isArray(intelligence.genealogy.timeline) &&
                    (intelligence.genealogy.timeline as Array<Record<string, unknown>>).map((event, idx) => (
                      <div key={idx} className="timeline-entry">
                        <div className="entry-time">{formatDate(String(event.created_at))}</div>
                        <div className={`entry-type badge ${String(event.event_type) === "receipt" ? "badge-green" : String(event.event_type) === "sale" ? "badge-blue" : "badge-amber"}`}>
                          {String(event.event_type) === "receipt" ? "Nhập kho" : String(event.event_type) === "sale" ? "Xuất bán" : "Điều chỉnh"}
                        </div>
                        <div className="entry-delta">
                          {Number(event.quantity_delta) > 0 ? `+${String(event.quantity_delta)}` : String(event.quantity_delta)}
                        </div>
                        <div className="entry-note">
                          {event.note ? String(event.note) : (event.reference_type ? `Tham chiếu: ${String(event.reference_type)}` : "—")}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 3: SCENARIO SIMULATOR (WHAT-IF)                                */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "simulator" && (
        <div className="intel-content">
          <div className="intel-section">
            <div className="section-title-row">
              <div className="title-with-icon">
                <TrendingUp size={20} className="text-purple" />
                <h3>Scenario Simulator (Bộ mô phỏng What-If không ảnh hưởng dữ liệu thật)</h3>
              </div>
            </div>
            <p className="section-help">
              Mô phỏng các tình huống thực tế để đánh giá rủi ro đứt hàng, tính toán lượng hàng an toàn cần chuẩn bị và ước tính doanh thu có nguy cơ bị mất mát.
            </p>

            <div className="simulator-config-card card">
              <div className="sim-field-group">
                <label htmlFor="simScenarioType">Chọn loại kịch bản:</label>
                <select
                  id="simScenarioType"
                  value={intelligence.scenarioType}
                  onChange={(e) => intelligence.setScenarioType(e.target.value)}
                >
                  <option value="demand_surge">Tăng trưởng nhu cầu (Dịp Lễ / Flash Sale)</option>
                  <option value="supplier_delay">Nhà cung cấp giao hàng trễ</option>
                </select>
              </div>

              {intelligence.scenarioType === "demand_surge" ? (
                <div className="sim-field-group">
                  <label htmlFor="surgeInput">Mức tăng trưởng dự kiến so với ngày thường (%):</label>
                  <input
                    id="surgeInput"
                    type="number"
                    min="10"
                    max="500"
                    step="10"
                    value={intelligence.scenarioParams.surge_pct}
                    onChange={(e) =>
                      intelligence.setScenarioParams({
                        ...intelligence.scenarioParams,
                        surge_pct: Number(e.target.value),
                      })
                    }
                  />
                </div>
              ) : (
                <div className="sim-field-group">
                  <label htmlFor="delayInput">Số ngày dự kiến NCC giao hàng trễ (ngày):</label>
                  <input
                    id="delayInput"
                    type="number"
                    min="1"
                    max="60"
                    value={intelligence.scenarioParams.delay_days}
                    onChange={(e) =>
                      intelligence.setScenarioParams({
                        ...intelligence.scenarioParams,
                        delay_days: Number(e.target.value),
                      })
                    }
                  />
                </div>
              )}

              <div className="sim-field-group">
                <label htmlFor="horizonInput">Khung thời gian mô phỏng (ngày):</label>
                <input
                  id="horizonInput"
                  type="number"
                  min="7"
                  max="90"
                  value={intelligence.scenarioParams.horizon_days}
                  onChange={(e) =>
                    intelligence.setScenarioParams({
                      ...intelligence.scenarioParams,
                      horizon_days: Number(e.target.value),
                    })
                  }
                />
              </div>

              <div className="sim-submit-row">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => void intelligence.runSimulation()}
                  disabled={intelligence.loadingSimulation}
                >
                  <Play size={16} />
                  {intelligence.loadingSimulation ? "Đang tính toán mô phỏng..." : "Chạy mô phỏng kịch bản"}
                </button>
              </div>
            </div>

            {/* Simulation Results Table */}
            {intelligence.simulationResults.length > 0 && (
              <div className="card table-card">
                <div className="sim-summary-header">
                  <h4>Kết quả dự báo What-If:</h4>
                  <span className="risk-count-badge">
                    {intelligence.simulationResults.filter((r) => r.is_stockout_risk).length} mặt hàng có rủi ro đứt kho
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Sản phẩm / SKU</th>
                        <th className="text-right">Tồn khả dụng</th>
                        <th className="text-right">Nhu cầu mô phỏng/ngày</th>
                        <th className="text-right">Dự kiến hết hàng sau</th>
                        <th className="text-right">Lượng đệm cần bù</th>
                        <th className="text-right">Doanh thu nguy cơ mất</th>
                      </tr>
                    </thead>
                    <tbody>
                      {intelligence.simulationResults.map((item) => (
                        <tr key={item.variant_id} className={item.is_stockout_risk ? "row-risk" : ""}>
                          <td>
                            <strong>{item.product_name}</strong>
                            <div className="subtle-sku">{item.sku}</div>
                            <div className="subtle-insight">{item.insights}</div>
                          </td>
                          <td className="text-right">{item.current_available}</td>
                          <td className="text-right">{item.projected_daily_demand} cái/ngày</td>
                          <td className="text-right">
                            <span className={item.is_stockout_risk ? "text-danger-strong" : ""}>
                              {item.days_until_stockout > 100 ? "> 100 ngày" : `${item.days_until_stockout} ngày`}
                            </span>
                          </td>
                          <td className="text-right highlight-amber">
                            {item.suggested_buffer_qty > 0 ? `+${item.suggested_buffer_qty} cái` : "Đủ hàng"}
                          </td>
                          <td className="text-right highlight-red">
                            {item.potential_lost_revenue > 0 ? formatMoney(Number(item.potential_lost_revenue)) : "0 đ"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 4: INVENTORY FIREWALL                                          */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === "firewall" && (
        <div className="intel-content">
          <div className="intel-section">
            <div className="section-title-row">
              <div className="title-with-icon">
                <ShieldCheck size={20} className="text-green" />
                <h3>Inventory Firewall: Trạng thái chốt chặn & Toàn vẹn giao dịch</h3>
              </div>
            </div>
            <p className="section-help">
              Tường lửa kho giám sát bảo vệ giao dịch ở tầng PostgreSQL engine, bảo đảm tính nhất quán toán học và concurrency-safe.
            </p>

            <div className="firewall-grid">
              <div className="firewall-card status-active">
                <div className="firewall-card-icon"><ShieldCheck size={28} /></div>
                <div className="firewall-card-body">
                  <h4>1. Overdraft & Negative Stock Protection</h4>
                  <p>Bảo vệ tuyệt đối: Mọi lệnh trừ kho hoặc đặt giữ đều khóa dòng với `FOR UPDATE` theo thứ tự xác định (Deterministic order) chống Deadlock và không bao giờ cho phép tồn âm.</p>
                  <span className="firewall-tag active">ĐANG BẬT & BẢO VỆ 100%</span>
                </div>
              </div>

              <div className="firewall-card status-active">
                <div className="firewall-card-icon"><History size={28} /></div>
                <div className="firewall-card-body">
                  <h4>2. Append-Only Tamper-Proof Audit Trigger</h4>
                  <p>Mọi bản ghi sự kiện `audit_events` và `inventory_ledger` đều được bảo vệ bởi trigger cấp database chặn lệnh UPDATE/DELETE, chống gian lận kiểm kê.</p>
                  <span className="firewall-tag active">BẢO VỆ BẤT BIẾN</span>
                </div>
              </div>

              <div className="firewall-card status-active">
                <div className="firewall-card-icon"><AlertTriangle size={28} /></div>
                <div className="firewall-card-body">
                  <h4>3. Zombie Reservation Auto-Quarantine</h4>
                  <p>Tự động phát hiện các đơn hàng online hoặc quầy giam giữ tồn kho quá 48h/7 ngày và cung cấp cơ chế 1-click giải phóng an toàn.</p>
                  <span className="firewall-tag active">TỰ ĐỘNG QUÉT</span>
                </div>
              </div>

              <div className="firewall-card status-active">
                <div className="firewall-card-icon"><Boxes size={28} /></div>
                <div className="firewall-card-body">
                  <h4>4. Ledger Continuity & Balance Reconciler</h4>
                  <p>So khớp tức thời giữa tổng biến động sổ kho (`inventory_ledger.quantity_delta`) và tồn thực tế (`inventory_balances.on_hand`). Đảm bảo độ lệch bằng 0.</p>
                  <span className="firewall-tag active">KHỚP TOÀN BỘ SỔ KHO</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {pendingZombieOrder && (
        <ConfirmActionDialog
          eyebrow="INVENTORY DETECTIVE"
          title="Hủy đơn và giải phóng tồn?"
          summary={`Đơn ${pendingZombieOrder.number}`}
          description="Thao tác này sẽ hủy đơn hàng và giải phóng lượng hàng đang giữ trong kho."
          confirmLabel="Hủy đơn & giải phóng tồn"
          busyLabel="Đang hủy đơn..."
          tone="danger"
          busy={intelligence.firewallBusy}
          onConfirm={() => void confirmZombieRelease()}
          onClose={() => {
            if (!intelligence.firewallBusy) setPendingZombieOrder(null);
          }}
        />
      )}
    </div>
  );
}
