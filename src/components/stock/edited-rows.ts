import type { StockSort } from "@/modules/stock/stock-query";
import type { StockEdits } from "./stock-edits";
import type { ListedRow } from "./stock-row";
import type { StockView } from "./stock-view";

const { compare } = new Intl.Collator("en");

type Compare = (a: ListedRow, b: ListedRow) => number;

const COMPARE: Record<
  Exclude<StockSort, "available" | "lastSynced">,
  Compare
> = {
  sku: (a, b) => compare(a.sku, b.sku),
  product: (a, b) => compare(a.productTitle, b.productTitle),
  variant: (a, b) => compare(a.variantTitle, b.variantTitle),
};

export function editedRowsAt(edits: StockEdits, locationId: string) {
  return [...edits.values()]
    .filter((edit) => edit.locationId === locationId)
    .map(({ row }) => row);
}

/** The server cannot do this, because it does not know the edits. */
export function filterAndSort(
  rows: ListedRow[],
  { search, maxQuantity, sort, direction }: StockView,
) {
  const text = search.toLowerCase();
  const sign = direction === "asc" ? 1 : -1;

  return rows
    .filter(
      (row) =>
        [row.sku, row.productTitle].some((value) =>
          value.toLowerCase().includes(text),
        ) &&
        (maxQuantity === undefined ||
          (quantity(row) ?? Infinity) <= maxQuantity),
    )
    .sort(
      (a, b) =>
        compareRows(a, b, sort, sign) ||
        sign * (a.variantId < b.variantId ? -1 : 1),
    );
}

function compareRows(
  a: ListedRow,
  b: ListedRow,
  sort: StockSort,
  sign: number,
) {
  if (sort === "available") return nullsLast(quantity(a), quantity(b), sign);
  if (sort === "lastSynced") {
    return nullsLast(time(a.lastSyncedAt), time(b.lastSyncedAt), sign);
  }
  return sign * COMPARE[sort](a, b);
}

function nullsLast(a: number | null, b: number | null, sign: number) {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return sign * (a - b);
}

function quantity({ tracked, available }: ListedRow) {
  return tracked ? available : null;
}

function time(iso: string | null) {
  return iso === null ? null : Date.parse(iso);
}
