import type { StockRow } from "@/modules/stock/stock-query";

export interface ListedRow extends StockRow {
  /** Deleted in Shopify after the user edited it. */
  deleted?: true;
}

export type ReadOnlyReason = "deleted" | "notTracked" | "notStocked";

export const READ_ONLY_TEXT: Record<ReadOnlyReason, string> = {
  deleted:
    "This variant was deleted in Shopify, so its quantity cannot be edited.",
  notTracked:
    "Shopify does not track the quantity of this variant, so it cannot be edited.",
  notStocked:
    "This variant is not stocked at this location, so there is no quantity to edit.",
};

export type RowQuantity = Pick<ListedRow, "tracked" | "available" | "deleted">;

export function readOnlyReason(row: RowQuantity): ReadOnlyReason | null {
  if (row.deleted) return "deleted";
  if (!row.tracked) return "notTracked";
  return row.available === null ? "notStocked" : null;
}

export function describeRow({ sku, productTitle, variantTitle }: StockRow) {
  return sku || `${productTitle} ${variantTitle}`;
}
