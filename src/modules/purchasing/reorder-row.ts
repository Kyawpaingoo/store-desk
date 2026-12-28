import type { ReorderResult } from "@/modules/reorder";
import type { SalesStatus } from "@/modules/sync/sales-status";
import type { Currency, VariantLabel } from "./supplier";

export interface OpenOrder {
  id: string;
  number: string;
  status: "draft" | "submitted";
  /** Of this variant. */
  quantity: number;
}

export interface ReorderRow {
  variant: VariantLabel;
  /** Added up over all active locations. Negative when Shopify has oversold. */
  available: number;
  /** On orders that are approved, sent or accepted. */
  onOrder: number;
  /** The preferred one. */
  supplier: { id: string; name: string; currency: Currency } | null;
  /** Decimal text in the supplier's currency. */
  unitCost: string | null;
  calculation: ReorderResult;
  /** Not approved yet, newest first. Only a warning: the calculation does not count them. */
  openOrders: OpenOrder[];
}

export interface ReorderPage {
  /** Every tracked variant that is not deleted, by SKU. */
  rows: ReorderRow[];
  sales: SalesStatus;
}
