import { formatCount } from "@/components/format";
import type { StockRow } from "@/modules/stock/stock-query";

export const STOCK_STATUS_LABELS = {
  notTracked: "Not tracked",
  notStocked: "Not stocked here",
  outOfStock: "Out of stock",
  inStock: "In stock",
} as const;

export type StockStatus = keyof typeof STOCK_STATUS_LABELS;

type Quantity = Pick<StockRow, "tracked" | "available">;

export function stockStatus({ tracked, available }: Quantity): StockStatus {
  if (!tracked) return "notTracked";
  if (available === null) return "notStocked";
  return available <= 0 ? "outOfStock" : "inStock";
}

// Shopify's name for the only variant of a product without options.
const NO_OPTIONS = "Default Title";

/** Null when the product has no options to tell its variants apart. */
export function formatVariant({ variantTitle }: Pick<StockRow, "variantTitle">) {
  return variantTitle === NO_OPTIONS ? null : variantTitle;
}

/** Null when the number means nothing, because Shopify does not maintain it. */
export function formatAvailable({ tracked, available }: Quantity) {
  return tracked && available !== null ? formatCount(available) : null;
}
