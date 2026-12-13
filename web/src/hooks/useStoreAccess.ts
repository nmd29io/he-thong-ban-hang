import { activeSelection } from "../lib/storeSelection";
import { useCallback, useEffect, useRef, useState } from "react";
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

  const sequence = useRef(0);
  const [accessVersion, setAccessVersion] = useState(0);
  const loadStoreAccess = useCallback(async (uid: string) => {
    const request = ++sequence.current;
    setAccessLoading(true);
    setError("");
    setMemberships([]);
    setStores([]);
    setWarehouses([]);
    try {
      const membershipResult = await supabase
        .from("store_memberships")
        .select("store_id,user_id,role,permissions,is_active,created_at")
        .eq("user_id", uid)
        .eq("is_active", true)
        .order("created_at");
      if (request !== sequence.current) return [];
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
      if (request !== sequence.current) return [];
      if (storeResult.error) throw storeResult.error;
      const availableStores = storeResult.data ?? [];
      setStores(availableStores);
      setSelectedStoreId(current => activeSelection(availableStores, current));
      setAccessVersion(request);
      return availableStores;
    } catch (loadError) {
      if (request !== sequence.current) return [];
      setSelectedStoreId("");
      setSelectedWarehouseId("");
      setError(errorText(loadError, "Không tải được quyền truy cập cửa hàng."));
      return [];
    } finally {
      if (request === sequence.current) setAccessLoading(false);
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
    const generation = ++sequence.current;
    if (userId) {
      void Promise.resolve().then(() => {
        if (generation !== sequence.current) return;
        setSelectedStoreId("");
        setSelectedWarehouseId("");
        return loadStoreAccess(userId);
      });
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
    if (!selectedStoreId || accessLoading) return;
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
        setSelectedWarehouseId(current => activeSelection(rows, current));
      });
    return () => {
      alive = false;
    };
  }, [selectedStoreId, accessLoading, accessVersion]);

  return {
    stores,
    selectedStoreId,
    setSelectedStoreId,
    warehouses,
    selectedWarehouseId: warehouses.some(w => w.id === selectedWarehouseId) ? selectedWarehouseId : "",
    setSelectedWarehouseId,
    memberships,
    accessLoading,
    accessError: error,
    refreshAccess: loadStoreAccess,
    createStore,
  };
}
