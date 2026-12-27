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

const numberFormat = new Intl.NumberFormat("en");

export function formatCount(count: number) {
  return numberFormat.format(count);
}

/** Null when the number means nothing, because Shopify does not maintain it. */
export function formatAvailable({ tracked, available }: Quantity) {
  return tracked && available !== null ? formatCount(available) : null;
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();

export function formatDateTime(iso: string, timeZone: string) {
  let format = dateFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    });
    dateFormats.set(timeZone, format);
  }
  return format.format(new Date(iso));
}
