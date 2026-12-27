import { formatCount } from "@/components/format";
import type { StockRow } from "@/modules/stock/stock-query";
import { isChangedInShopify, type StockEdit } from "./stock-edits";
import { readOnlyReason, type RowQuantity } from "./stock-row";

export const STOCK_STATUS_LABELS = {
  deleted: "Deleted in Shopify",
  notTracked: "Not tracked",
  notStocked: "Not stocked here",
  outOfStock: "Out of stock",
  inStock: "In stock",
  edited: "Edited",
  changed: "Changed in Shopify",
} as const;

export type StockStatus = keyof typeof STOCK_STATUS_LABELS;

export function stockStatus(row: RowQuantity, edit?: StockEdit): StockStatus {
  const reason = readOnlyReason(edit?.row ?? row);
  if (reason) return reason;
  if (edit) return isChangedInShopify(edit) ? "changed" : "edited";
  return (row.available ?? 0) <= 0 ? "outOfStock" : "inStock";
}

// Shopify's name for the only variant of a product without options.
const NO_OPTIONS = "Default Title";

/** Null when the product has no options to tell its variants apart. */
export function formatVariant({
  variantTitle,
}: Pick<StockRow, "variantTitle">) {
  return variantTitle === NO_OPTIONS ? null : variantTitle;
}

/** Null when the number means nothing, because Shopify does not maintain it. */
export function formatAvailable({ tracked, available }: RowQuantity) {
  return tracked && available !== null ? formatCount(available) : null;
}

export function formatDifference(difference: number) {
  const sign = difference > 0 ? "+" : "\u2212";
  return `${sign}${formatCount(Math.abs(difference))}`;
}
