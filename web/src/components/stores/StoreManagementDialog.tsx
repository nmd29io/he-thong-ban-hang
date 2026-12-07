import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, LoaderCircle, Store, Warehouse, X } from "lucide-react";
import { supabase } from "../../lib/supabase";
import type { StoreOption, WarehouseOption } from "../../lib/types";
import { errorText } from "../../lib/utils";

type StoreCreationInput = {
  storeCode: string;
  storeName: string;
  warehouseCode: string;
  warehouseName: string;
};

type StoreManagementDialogProps = {
  stores: StoreOption[];
  onClose: () => void;
  onCreateStore: (input: StoreCreationInput) => Promise<string>;
  onSavedStorefront: () => void;
};

function storeManagementErrorText(value: unknown, fallback: string) {
  if (typeof value !== "object" || value === null) return errorText(value, fallback);
  if ("code" in value && typeof value.code === "string" &&
    ["PGRST202", "PGRST204", "42883", "42703"].includes(value.code)) {
    return "Supabase chưa có các RPC/cột quản lý chuỗi. Cần áp dụng migration 20261204170000_chain_store_management trước khi dùng tính năng này.";
  }
  if ("message" in value && typeof value.message === "string") return value.message;
  return errorText(value, fallback);
}

export function StoreManagementDialog({
  stores,
  onClose,
  onCreateStore,
  onSavedStorefront,
}: StoreManagementDialogProps) {
  const [storeCode, setStoreCode] = useState("");
  const [storeName, setStoreName] = useState("");
  const [warehouseCode, setWarehouseCode] = useState("KHO-CHINH");
  const [warehouseName, setWarehouseName] = useState("Kho chính");
  const [storefrontStoreId, setStorefrontStoreId] = useState(stores[0]?.id ?? "");
  const [storefrontWarehouseId, setStorefrontWarehouseId] = useState("");
  const [preferredWarehouseId, setPreferredWarehouseId] = useState("");
  const [storefrontWarehouses, setStorefrontWarehouses] = useState<WarehouseOption[]>([]);
  const [storefrontLoading, setStorefrontLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdMessage, setCreatedMessage] = useState("");

  useEffect(() => {
    let alive = true;
    async function loadStorefrontLocation() {
      const { data, error: locationError } = await supabase
        .from("stores")
        .select("id,storefront_warehouse_id")
        .not("storefront_warehouse_id", "is", null)
        .maybeSingle();
      if (!alive) return;
      if (locationError) {
        setSchemaReady(false);
        setError(storeManagementErrorText(locationError, "Không tải được cấu hình Shop online."));
        setStorefrontLoading(false);
        return;
      }
      setStorefrontStoreId(data?.id ?? stores[0]?.id ?? "");
      setPreferredWarehouseId(data?.storefront_warehouse_id ?? "");
      setSchemaReady(true);
      setStorefrontLoading(false);
    }
    void loadStorefrontLocation();
    return () => {
      alive = false;
    };
  }, [stores]);

  useEffect(() => {
    let alive = true;
    if (!storefrontStoreId) return;

    void supabase
      .from("warehouses")
      .select("id,name")
      .eq("store_id", storefrontStoreId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error: warehouseError }) => {
        if (!alive) return;
        if (warehouseError) {
          setError(storeManagementErrorText(warehouseError, "Không tải được kho của cửa hàng."));
          return;
        }
        const options = data ?? [];
        setStorefrontWarehouses(options);
        setStorefrontWarehouseId((current) => {
          if (preferredWarehouseId && options.some((warehouse) => warehouse.id === preferredWarehouseId)) {
            return preferredWarehouseId;
          }
          return options.some((warehouse) => warehouse.id === current)
            ? current
            : options[0]?.id ?? "";
        });
      });

    return () => {
      alive = false;
    };
  }, [preferredWarehouseId, storefrontStoreId]);

  async function submitCreateStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setCreatedMessage("");
    try {
      const createdStoreId = await onCreateStore({
        storeCode,
        storeName,
        warehouseCode,
        warehouseName,
      });
      const createdStore = stores.find((store) => store.id === createdStoreId);
      setCreatedMessage(`Đã tạo cửa hàng${createdStore ? ` ${createdStore.name}` : ""} và kho chính. Bạn đã được cấp quyền chủ cửa hàng.`);
      setStoreCode("");
      setStoreName("");
    } catch (createError) {
      setError(storeManagementErrorText(createError, "Không tạo được cửa hàng."));
    } finally {
      setBusy(false);
    }
  }

  async function submitStorefrontLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!storefrontStoreId || !storefrontWarehouseId) {
      setError("Hãy chọn cửa hàng và kho đang hoạt động.");
      return;
    }
    setBusy(true);
    setError("");
    setCreatedMessage("");
    try {
      const { error: saveError } = await supabase.rpc("set_storefront_location", {
        p_store_id: storefrontStoreId,
        p_warehouse_id: storefrontWarehouseId,
      });
      if (saveError) throw saveError;
      setPreferredWarehouseId(storefrontWarehouseId);
      onSavedStorefront();
    } catch (saveError) {
      setError(storeManagementErrorText(saveError, "Không lưu được cấu hình Shop online."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="payment-modal-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="payment-dialog store-management-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-management-title"
        aria-busy={busy}
      >
        <header className="payment-dialog-header">
          <div>
            <span className="payment-dialog-eyebrow">QUẢN LÝ CHUỖI</span>
            <h2 id="store-management-title">Cửa hàng và Shop online</h2>
          </div>
          <button className="payment-dialog-close" onClick={onClose} disabled={busy} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        {error && <p className="store-management-error" role="alert">{error}</p>}
        {createdMessage && (
          <p className="store-management-success" role="status">
            <CheckCircle2 size={17} /> {createdMessage}
          </p>
        )}

        <section className="store-management-section">
          <div className="store-management-heading">
            <Store size={18} />
            <div>
              <h3>Tạo cửa hàng</h3>
              <p>Tạo cửa hàng, kho chính và quyền chủ cửa hàng cùng lúc.</p>
            </div>
          </div>
          <form className="store-management-form" onSubmit={(event) => void submitCreateStore(event)}>
            <label className="form-field">
              <span>Mã cửa hàng</span>
              <input
                required
                minLength={2}
                maxLength={40}
                pattern="[A-Za-z0-9][A-Za-z0-9_-]*"
                value={storeCode}
                onChange={(event) => setStoreCode(event.target.value)}
                placeholder="VD: CHI-NHANH-02"
              />
            </label>
            <label className="form-field">
              <span>Tên cửa hàng</span>
              <input
                required
                maxLength={120}
                value={storeName}
                onChange={(event) => setStoreName(event.target.value)}
                placeholder="VD: Cửa hàng Quận 2"
              />
            </label>
            <div className="store-management-form-row">
              <label className="form-field">
                <span>Mã kho chính</span>
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  pattern="[A-Za-z0-9][A-Za-z0-9_-]*"
                  value={warehouseCode}
                  onChange={(event) => setWarehouseCode(event.target.value)}
                />
              </label>
              <label className="form-field">
                <span>Tên kho chính</span>
                <input
                  required
                  maxLength={120}
                  value={warehouseName}
                  onChange={(event) => setWarehouseName(event.target.value)}
                />
              </label>
            </div>
            <button className="button button-primary" type="submit" disabled={busy || !schemaReady}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <Store size={16} />}
              Tạo cửa hàng
            </button>
          </form>
        </section>

        <section className="store-management-section">
          <div className="store-management-heading">
            <Warehouse size={18} />
            <div>
              <h3>Địa điểm bán online</h3>
              <p>Shop công khai dùng một cửa hàng và một kho đã chọn ở đây.</p>
            </div>
          </div>
          <form className="store-management-form" onSubmit={(event) => void submitStorefrontLocation(event)}>
            <label className="form-field">
              <span>Cửa hàng</span>
              <select
                required
                value={storefrontStoreId}
                onChange={(event) => setStorefrontStoreId(event.target.value)}
                disabled={storefrontLoading || stores.length === 0}
              >
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>{store.name}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Kho xuất hàng</span>
              <select
                required
                value={storefrontWarehouseId}
                onChange={(event) => setStorefrontWarehouseId(event.target.value)}
                disabled={storefrontLoading || storefrontWarehouses.length === 0}
              >
                {storefrontWarehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                ))}
              </select>
            </label>
            {storefrontWarehouses.length === 0 && !storefrontLoading && (
              <p className="store-management-hint">Cửa hàng này chưa có kho đang hoạt động.</p>
            )}
            <button
              className="button button-secondary"
              type="submit"
              disabled={busy || !schemaReady || storefrontLoading || !storefrontStoreId || !storefrontWarehouseId}
            >
              {busy ? <LoaderCircle className="spin" size={16} /> : <CheckCircle2 size={16} />}
              Lưu địa điểm Shop
            </button>
          </form>
        </section>
      </section>
    </div>
  );
}
