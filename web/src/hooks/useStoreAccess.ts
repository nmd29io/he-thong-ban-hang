import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { Membership, StoreOption, WarehouseOption } from "../lib/types";
import { errorText } from "../lib/utils";

export function useStoreAccess(userId: string | null) {
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState("");
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [accessLoading, setAccessLoading] = useState(true);
  const [error, setError] = useState("");

  const loadStoreAccess = useCallback(async (uid: string) => {
    setAccessLoading(true);
    setError("");
    setMemberships([]);
    setStores([]);
    setSelectedStoreId("");
    setWarehouses([]);
    setSelectedWarehouseId("");
    try {
      const membershipResult = await supabase
        .from("store_memberships")
        .select("store_id,user_id,role,permissions,is_active,created_at")
        .eq("user_id", uid)
        .eq("is_active", true)
        .order("created_at");
      if (membershipResult.error) throw membershipResult.error;

      const membershipRows = membershipResult.data ?? [];
      setMemberships(membershipRows);
      if (membershipRows.length === 0) {
        setStores([]);
        setSelectedStoreId("");
        setWarehouses([]);
        setSelectedWarehouseId("");
        return [];
      }

      const storeIds = membershipRows.map((m) => m.store_id);
      const storeResult = await supabase
        .from("stores")
        .select("id,code,name")
        .in("id", storeIds)
        .eq("is_active", true)
        .order("name");
      if (storeResult.error) throw storeResult.error;
      const availableStores = storeResult.data ?? [];
      setStores(availableStores);
      setSelectedStoreId(availableStores[0]?.id ?? "");
      return availableStores;
    } catch (loadError) {
      setError(errorText(loadError, "Không tải được quyền truy cập cửa hàng."));
      return [];
    } finally {
      setAccessLoading(false);
    }
  }, []);

  const createStore = useCallback(async (input: {
    storeCode: string;
    storeName: string;
    warehouseCode: string;
    warehouseName: string;
  }) => {
    if (!userId) throw new Error("Bạn cần đăng nhập để tạo cửa hàng.");
    const { data, error: createError } = await supabase.rpc("create_store_with_warehouse", {
      p_store_code: input.storeCode,
      p_store_name: input.storeName,
      p_warehouse_code: input.warehouseCode,
      p_warehouse_name: input.warehouseName,
    });
    if (createError) throw createError;

    const createdStoreId = data?.[0]?.store_id;
    if (!createdStoreId) throw new Error("Không nhận được mã cửa hàng vừa tạo.");

    const availableStores = await loadStoreAccess(userId);
    if (!availableStores.some((store) => store.id === createdStoreId)) {
      throw new Error("Đã tạo cửa hàng nhưng không tải được quyền truy cập. Hãy làm mới danh sách.");
    }

    setSelectedStoreId(createdStoreId);
    return createdStoreId;
  }, [loadStoreAccess, userId]);

  useEffect(() => {
    if (userId) {
      void Promise.resolve().then(() => loadStoreAccess(userId));
    } else {
      void Promise.resolve().then(() => {
        setMemberships([]);
        setStores([]);
        setSelectedStoreId("");
        setWarehouses([]);
        setSelectedWarehouseId("");
        setAccessLoading(false);
      });
    }
  }, [loadStoreAccess, userId]);

  useEffect(() => {
    if (!selectedStoreId) return;
    let alive = true;
    void supabase
      .from("warehouses")
      .select("id,name")
      .eq("store_id", selectedStoreId)
      .eq("is_active", true)
      .order("name")
      .then(({ data, error: warehouseError }) => {
        if (!alive) return;
        if (warehouseError) {
          setError(warehouseError.message);
          return;
        }
        const rows = data ?? [];
        setWarehouses(rows);
        setSelectedWarehouseId((current) =>
          rows.some((w) => w.id === current) ? current : rows[0]?.id ?? "",
        );
      });
    return () => {
      alive = false;
    };
  }, [selectedStoreId]);

  return {
    stores,
    selectedStoreId,
    setSelectedStoreId,
    warehouses,
    selectedWarehouseId,
    setSelectedWarehouseId,
    memberships,
    accessLoading,
    accessError: error,
    refreshAccess: loadStoreAccess,
    createStore,
  };
}
