import { useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import type {
  HistoricalInventoryItem,
  GenealogyExplanation,
  InventoryAnomaly,
  ScenarioSimulationItem,
  CopilotInsight,
  Notice,
} from "../lib/types";

export function useIntelligence(
  storeId: string,
  warehouseId: string,
  userId: string | null,
  onInvalidateData: () => void,
  setNotice: (notice: Notice | null) => void,
  setError: (msg: string) => void,
) {
  const queryClient = useQueryClient();

  // ── 1. TIME MACHINE ────────────────────────────────────────────────────────
  const [asOfDate, setAsOfDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 16); // YYYY-MM-DDTHH:mm
  });
  const [historicalInventory, setHistoricalInventory] = useState<HistoricalInventoryItem[]>([]);
  const [loadingAsOf, setLoadingAsOf] = useState(false);

  const fetchInventoryAsOf = useCallback(async (targetDate?: string) => {
    if (!storeId || !warehouseId) return;
    const dateToQuery = targetDate ?? asOfDate;
    setLoadingAsOf(true);
    try {
      const { data, error } = await supabase.rpc("get_inventory_as_of", {
        p_store_id: storeId,
        p_warehouse_id: warehouseId,
        p_as_of: new Date(dateToQuery).toISOString(),
      });
      if (error) throw error;
      setHistoricalInventory((data as HistoricalInventoryItem[]) ?? []);
    } catch (err: unknown) {
      console.error("Time Machine fetch error:", err);
      setError(err instanceof Error ? err.message : "Không thể phục dựng tồn kho quá khứ.");
    } finally {
      setLoadingAsOf(false);
    }
  }, [storeId, warehouseId, asOfDate, setError]);

  // ── 2. DATA GENEALOGY ──────────────────────────────────────────────────────
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [genealogy, setGenealogy] = useState<GenealogyExplanation | null>(null);
  const [loadingGenealogy, setLoadingGenealogy] = useState(false);

  const fetchGenealogy = useCallback(async (variantId: string) => {
    if (!storeId || !warehouseId || !variantId) return;
    setSelectedVariantId(variantId);
    setLoadingGenealogy(true);
    try {
      const { data, error } = await supabase.rpc("explain_inventory_genealogy", {
        p_store_id: storeId,
        p_warehouse_id: warehouseId,
        p_variant_id: variantId,
      });
      if (error) throw error;
      const result = (data as GenealogyExplanation[])?.[0] ?? null;
      setGenealogy(result);
    } catch (err: unknown) {
      console.error("Genealogy error:", err);
      setError(err instanceof Error ? err.message : "Không thể truy nguyên phả hệ tồn kho.");
    } finally {
      setLoadingGenealogy(false);
    }
  }, [storeId, warehouseId, setError]);

  // ── 3. INVENTORY DETECTIVE (TanStack Query) ─────────────────────────────────
  const anomaliesQuery = useQuery({
    queryKey: ["inventory-anomalies", storeId, warehouseId],
    enabled: Boolean(storeId && warehouseId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("detect_inventory_anomalies", {
        p_store_id: storeId,
        p_warehouse_id: warehouseId,
      });
      if (error) throw error;
      return (data as InventoryAnomaly[]) ?? [];
    },
  });

  // ── 4. BUSINESS COPILOT (TanStack Query) ───────────────────────────────────
  const copilotQuery = useQuery({
    queryKey: ["copilot-insights", storeId, warehouseId],
    enabled: Boolean(storeId && warehouseId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_business_copilot_insights", {
        p_store_id: storeId,
        p_warehouse_id: warehouseId,
      });
      if (error) throw error;
      return (data as CopilotInsight[]) ?? [];
    },
  });

  // ── 5. SCENARIO SIMULATOR ──────────────────────────────────────────────────
  const [scenarioType, setScenarioType] = useState<string>("demand_surge");
  const [scenarioParams, setScenarioParams] = useState({
    surge_pct: 50,
    delay_days: 7,
    horizon_days: 14,
  });
  const [simulationResults, setSimulationResults] = useState<ScenarioSimulationItem[]>([]);
  const [loadingSimulation, setLoadingSimulation] = useState(false);

  const runSimulation = useCallback(async () => {
    if (!storeId || !warehouseId) return;
    setLoadingSimulation(true);
    try {
      const { data, error } = await supabase.rpc("simulate_inventory_scenario", {
        p_store_id: storeId,
        p_warehouse_id: warehouseId,
        p_scenario_type: scenarioType,
        p_params: scenarioParams,
      });
      if (error) throw error;
      setSimulationResults((data as ScenarioSimulationItem[]) ?? []);
      setNotice({ kind: "success", text: "Đã hoàn thành mô phỏng kịch bản thành công!" });
    } catch (err: unknown) {
      console.error("Simulation error:", err);
      setError(err instanceof Error ? err.message : "Không thể chạy mô phỏng kịch bản.");
    } finally {
      setLoadingSimulation(false);
    }
  }, [storeId, warehouseId, scenarioType, scenarioParams, setNotice, setError]);

  // ── 6. INVENTORY FIREWALL: Release Zombie Reservation ──────────────────────
  const [firewallBusy, setFirewallBusy] = useState(false);

  const releaseZombieReservation = useCallback(async (orderId: string) => {
    if (!storeId || !orderId || !userId) return;
    setFirewallBusy(true);
    try {
      const { data, error } = await supabase.rpc("firewall_release_zombie_reservations", {
        p_store_id: storeId,
        p_order_id: orderId,
        p_actor_id: userId,
      });
      if (error) throw error;
      setNotice({
        kind: "success",
        text: (data as string) || "Đã giải phóng tồn kho giam giữ thành công!",
      });
      // Invalidate queries
      void queryClient.invalidateQueries({ queryKey: ["inventory-anomalies", storeId, warehouseId] });
      onInvalidateData();
    } catch (err: unknown) {
      console.error("Firewall release error:", err);
      setError(err instanceof Error ? err.message : "Không thể giải phóng đơn zombie.");
    } finally {
      setFirewallBusy(false);
    }
  }, [storeId, warehouseId, userId, queryClient, onInvalidateData, setNotice, setError]);

  return {
    // Time Machine
    asOfDate,
    setAsOfDate,
    historicalInventory,
    loadingAsOf,
    fetchInventoryAsOf,

    // Data Genealogy
    selectedVariantId,
    genealogy,
    loadingGenealogy,
    fetchGenealogy,

    // Detective
    anomalies: anomaliesQuery.data ?? [],
    loadingAnomalies: anomaliesQuery.isLoading,
    fetchAnomalies: () => void anomaliesQuery.refetch(),

    // Simulator
    scenarioType,
    setScenarioType,
    scenarioParams,
    setScenarioParams,
    simulationResults,
    loadingSimulation,
    runSimulation,

    // Copilot
    copilotInsights: copilotQuery.data ?? [],
    loadingCopilot: copilotQuery.isLoading,
    fetchCopilotInsights: () => void copilotQuery.refetch(),

    // Firewall
    firewallBusy,
    releaseZombieReservation,
  };
}
