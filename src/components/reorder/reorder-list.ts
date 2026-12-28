import { formatCount } from "@/components/format";
import { parseQuantity } from "@/components/stock/quantity";
import { variantTitle } from "@/components/suppliers/variant-text";
import type { SortDirection } from "@/modules/stock/stock-query";
import {
  ORDER_MAX_QUANTITY,
  type NewPurchaseOrdersBody,
} from "@/modules/purchasing/purchase-order";
import type { OpenOrder, ReorderRow } from "@/modules/purchasing/reorder-row";

/** A row with one value for each column. Null means that the value is not known. */
export interface ReorderListRow {
  id: string;
  row: ReorderRow;
  sku: string;
  product: string;
  supplier: string | null;
  sold: number | null;
  available: number;
  onOrder: number;
  position: number | null;
  reorderPoint: number | null;
  targetStock: number | null;
  suggested: number | null;
  /** False while no sales were ever read. The suggestion is then only a lower limit. */
  isSalesKnown: boolean;
  safetyStock: number | null;
  leadTime: number | null;
  coverDays: number | null;
  cartonSize: number | null;
  minimumOrder: number | null;
}

export function toListRow(
  row: ReorderRow,
  isSalesKnown: boolean,
): ReorderListRow {
  const { variant, supplier, available, onOrder, calculation } = row;
  const known = calculation.status === "calculated" ? calculation : null;
  const withSales = isSalesKnown ? known : null;

  return {
    id: variant.id,
    row,
    sku: variant.sku,
    product: variantTitle(variant),
    supplier: supplier?.name ?? null,
    sold: withSales?.inputs.unitsSold28Days ?? null,
    available,
    onOrder,
    position: known?.stockPosition ?? null,
    reorderPoint: withSales?.reorderPoint ?? null,
    targetStock: withSales?.targetStock ?? null,
    suggested:
      known && (isSalesKnown || known.suggested > 0) ? known.suggested : null,
    isSalesKnown,
    safetyStock: known?.inputs.safetyStock ?? null,
    leadTime: known?.inputs.leadTimeDays ?? null,
    coverDays: known?.inputs.coverDays ?? null,
    cartonSize: known?.inputs.cartonSize ?? null,
    minimumOrder: known?.inputs.minimumOrder ?? null,
  };
}

export function suggestionText({ suggested, isSalesKnown }: ReorderListRow) {
  if (suggested === null) return "Unknown";
  return isSalesKnown
    ? formatCount(suggested)
    : `${formatCount(suggested)} or more`;
}

/** For example "On draft PO-0003 (120)". */
export function openOrderText({ status, number, quantity }: OpenOrder) {
  return `On ${status} ${number} (${formatCount(quantity)})`;
}

export const REORDER_SHOWS = ["all", "suggested", "setup"] as const;

export type ReorderSort = Exclude<
  keyof ReorderListRow,
  "id" | "row" | "isSalesKnown"
>;

export interface ReorderView {
  search: string;
  show: (typeof REORDER_SHOWS)[number];
  /** Empty for every supplier. */
  supplierId: string;
  sort: ReorderSort;
  direction: SortDirection;
}

export function needsSetup({ row }: ReorderListRow) {
  return row.calculation.status === "setup_needed";
}

const collator = new Intl.Collator("en");

/** Filters and sorts. Unknown values come last in both directions. */
export function arrangeRows(rows: ReorderListRow[], view: ReorderView) {
  const search = view.search.trim().toLowerCase();
  const sign = view.direction === "asc" ? 1 : -1;

  return rows
    .filter((entry) => {
      if (view.show === "suggested" && !entry.suggested) return false;
      if (view.show === "setup" && !needsSetup(entry)) return false;
      if (view.supplierId && entry.row.supplier?.id !== view.supplierId) {
        return false;
      }
      return `${entry.sku}\n${entry.product}`.toLowerCase().includes(search);
    })
    .toSorted((a, b) => {
      const [left, right] = [a[view.sort], b[view.sort]];
      if (left === null || right === null) {
        return Number(left === null) - Number(right === null);
      }
      return typeof left === "number" && typeof right === "number"
        ? sign * (left - right)
        : sign * collator.compare(String(left), String(right));
    });
}

export function listSuppliers(rows: ReorderListRow[]) {
  const names = new Map(
    rows.flatMap(({ row: { supplier } }) =>
      supplier ? [[supplier.id, supplier.name] as const] : [],
    ),
  );
  return [...names]
    .map(([id, name]) => ({ id, name }))
    .toSorted((a, b) => collator.compare(a.name, b.name));
}

/** What the user typed, by variant ID. */
export type TypedQuantities = ReadonlyMap<string, string>;

/** The suggestion until the user types something else. */
export function quantityText(entry: ReorderListRow, typed: TypedQuantities) {
  return typed.get(entry.id) ?? (entry.suggested ? String(entry.suggested) : "");
}

/** Null when the text is not a quantity that can be ordered. */
export function readOrderQuantity(text: string) {
  const quantity = parseQuantity(text);
  return quantity !== null && quantity >= 1 && quantity <= ORDER_MAX_QUANTITY
    ? quantity
    : null;
}

export interface OrderPlan {
  lines: NewPurchaseOrdersBody["lines"];
  /** One entry for each order that will be made. */
  orders: { supplierId: string; supplierName: string; lineCount: number }[];
  /** Selected rows without a quantity that can be ordered. */
  invalid: ReorderListRow[];
  /** Rows in `lines` that are already on a draft or submitted order. */
  alreadyOrdered: ReorderListRow[];
}

/** Keeps the order of `rows`, so the same choice always gives the same request. */
export function planOrders(
  rows: ReorderListRow[],
  selected: ReadonlySet<string>,
  typed: TypedQuantities,
): OrderPlan {
  const plan: OrderPlan = { lines: [], orders: [], invalid: [], alreadyOrdered: [] };

  for (const entry of rows) {
    const { supplier } = entry.row;
    if (!selected.has(entry.id) || needsSetup(entry) || !supplier) continue;
    const quantity = readOrderQuantity(quantityText(entry, typed));
    if (quantity === null) {
      plan.invalid.push(entry);
      continue;
    }
    plan.lines.push({ variantId: entry.id, supplierId: supplier.id, quantity });
    if (entry.row.openOrders.length > 0) plan.alreadyOrdered.push(entry);
    const order = plan.orders.find(({ supplierId }) => supplierId === supplier.id);
    if (order) order.lineCount += 1;
    else {
      plan.orders.push({
        supplierId: supplier.id,
        supplierName: supplier.name,
        lineCount: 1,
      });
    }
  }
  plan.orders.sort((a, b) => collator.compare(a.supplierName, b.supplierName));
  return plan;
}
