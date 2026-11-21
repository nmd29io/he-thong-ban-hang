import type { Database } from "./database.types";

export type Tables = Database["public"]["Tables"];
export type Product = Tables["products"]["Row"];
export type Variant = Tables["product_variants"]["Row"];
export type Balance = Tables["inventory_balances"]["Row"];
export type Order = Tables["sales_orders"]["Row"];
export type Customer = Tables["customers"]["Row"];
export type Payment = Tables["payments"]["Row"];
export type LedgerEntry = Tables["inventory_ledger"]["Row"];
export type Role = "owner" | "manager" | "cashier" | "stock_clerk" | "accountant";
export type { Permission } from "./permissions";
export type Screen = "pos" | "orders" | "products" | "inventory" | "customers" | "reports" | "access" | "audit" | "intelligence" | "shop" | "profile";
export type StoreOption = Pick<Tables["stores"]["Row"], "id" | "code" | "name">;
export type WarehouseOption = Pick<Tables["warehouses"]["Row"], "id" | "name">;
export type Membership = Pick<Tables["store_memberships"]["Row"], "store_id" | "user_id" | "role" | "permissions" | "is_active" | "created_at">;
export type Report = Database["public"]["Functions"]["get_store_report"]["Returns"][number];
export type Recommendation = Database["public"]["Functions"]["get_store_recommendations"]["Returns"][number];
export type AuditEvent = Database["public"]["Functions"]["get_audit_events"]["Returns"][number];
export type HistoricalInventoryItem = Database["public"]["Functions"]["get_inventory_as_of"]["Returns"][number];
export type GenealogyExplanation = Database["public"]["Functions"]["explain_inventory_genealogy"]["Returns"][number];
export type InventoryAnomaly = Database["public"]["Functions"]["detect_inventory_anomalies"]["Returns"][number];
export type ScenarioSimulationItem = Database["public"]["Functions"]["simulate_inventory_scenario"]["Returns"][number];
export type CopilotInsight = Database["public"]["Functions"]["get_business_copilot_insights"]["Returns"][number];

export type CatalogItem = {
  variantId: string;
  productId: string;
  productName: string;
  description: string | null;
  imageUrl: string | null;
  category: string | null;
  brand: string | null;
  sku: string;
  variantName: string;
  unitPrice: number;
  unit: string;
  onHand: number;
  reserved: number;
  available: number;
  isActive: boolean;
};

export type CartLine = { variantId: string; quantity: number };

export type Notice = { kind: "success" | "error"; text: string };

export type PendingOrder = { signature: string; key: string };

export type BulkReceiptLine = {
  id: string;
  sku: string;
  quantity: string;
  sourceLine: number;
  status: "ready" | "saved" | "error";
  error?: string;
  sourceError?: string;
};

export type BulkReceiptResponse = {
  results: Array<{
    row_id: string;
    success: boolean;
    result?: unknown;
    error?: string;
  }>;
};

export const orderStatusNames: Record<string, string> = {
  draft: "Nháp",
  pending_confirmation: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  fulfilled: "Hoàn tất",
  cancelled: "Đã hủy",
};
