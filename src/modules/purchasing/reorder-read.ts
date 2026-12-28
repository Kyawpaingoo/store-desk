import "server-only";
import { prisma } from "@/db/client";
import { Prisma } from "@/db/generated/client";
import {
  calculateReorder,
  formatMoney,
  MAX_REORDER_DAYS,
  MAX_REORDER_SETTING,
  type ReorderResult,
} from "@/modules/reorder";
import { getSalesStatus } from "@/modules/sync/sales-read";
import type { ReorderPage, ReorderRow } from "./reorder-row";
import { DEFAULT_REORDER_SETTING } from "./reorder-setting";
import type { Currency, VariantLabel } from "./supplier";

const MAX_ROWS = 5000;

interface ReorderRecord extends VariantLabel {
  unitsSold: number;
  available: number;
  onOrder: number;
  safetyStock: number | null;
  coverDays: number | null;
  supplierId: string | null;
  supplierName: string | null;
  currency: Currency | null;
  leadTimeDays: number | null;
  unitCostMinor: bigint | null;
  cartonSize: number | null;
  minimumOrder: number | null;
}

export async function getReorderPage(): Promise<ReorderPage> {
  const [suggestions, sales] = await Promise.all([
    findSuggestions(prisma),
    getSalesStatus(),
  ]);
  return { rows: suggestions.map(toRow), sales };
}

export interface ReorderSuggestion extends Omit<ReorderRow, "unitCost"> {
  unitCostMinor: bigint | null;
}

/** The page and new orders both use this, so an order stores what the page would show. */
export async function findSuggestions(
  db: Prisma.TransactionClient,
  variantIds?: string[],
): Promise<ReorderSuggestion[]> {
  const chosen = variantIds
    ? Prisma.sql`AND v.id = ANY(${variantIds}::uuid[])`
    : Prisma.empty;
  // float8 arrives as a number, and holds every whole number these sums can reach.
  const records = await db.$queryRaw<ReorderRecord[]>`
    SELECT
      v.id, v.sku, v.product_title AS "productTitle",
      v.variant_title AS "variantTitle",
      (
        SELECT coalesce(sum(d.units), 0)::float8 FROM daily_sales d
        WHERE d.variant_id = v.id
      ) AS "unitsSold",
      (
        SELECT coalesce(sum(s.available), 0)::float8 FROM stock_levels s
        JOIN locations l ON l.id = s.location_id AND l.active
        WHERE s.variant_id = v.id
      ) AS available,
      (
        SELECT coalesce(sum(pl.quantity), 0)::float8 FROM purchase_order_lines pl
        JOIN purchase_orders po ON po.id = pl.purchase_order_id
        WHERE pl.variant_id = v.id
          AND po.status IN ('approved', 'sent', 'accepted')
      ) AS "onOrder",
      r.safety_stock AS "safetyStock", r.cover_days AS "coverDays",
      p.id AS "supplierId", p.name AS "supplierName", p.currency,
      p.lead_time_days AS "leadTimeDays",
      i.unit_cost_minor AS "unitCostMinor", i.carton_size AS "cartonSize",
      i.minimum_order AS "minimumOrder"
    FROM variants v
    LEFT JOIN supplier_items i ON i.variant_id = v.id AND i.preferred
    LEFT JOIN suppliers p ON p.id = i.supplier_id
    LEFT JOIN reorder_settings r ON r.variant_id = v.id
    WHERE v.tracked AND v.deleted_at IS NULL ${chosen}
    ORDER BY v.sku, v.id
    LIMIT ${MAX_ROWS}`;
  return records.map(toSuggestion);
}

function toSuggestion(record: ReorderRecord): ReorderSuggestion {
  const { id, sku, productTitle, variantTitle, available, onOrder } = record;
  const { supplierId, supplierName, currency, unitCostMinor } = record;
  return {
    variant: { id, sku, productTitle, variantTitle },
    available,
    onOrder,
    supplier:
      supplierId && supplierName && currency
        ? { id: supplierId, name: supplierName, currency }
        : null,
    unitCostMinor,
    calculation: calculate(record),
  };
}

/**
 * The database accepts larger settings than the calculation does, and one bad value must not
 * break the whole page. The calculation shows the values it used.
 */
function calculate(record: ReorderRecord): ReorderResult {
  const { leadTimeDays, cartonSize } = record;
  const safetyStock = record.safetyStock ?? DEFAULT_REORDER_SETTING.safetyStock;
  const coverDays = record.coverDays ?? DEFAULT_REORDER_SETTING.coverDays;
  return calculateReorder({
    unitsSold28Days: record.unitsSold,
    safetyStock: Math.min(safetyStock, MAX_REORDER_SETTING),
    coverDays: Math.min(coverDays, MAX_REORDER_DAYS),
    available: record.available,
    onOrder: record.onOrder,
    hasSupplier: record.supplierId !== null,
    leadTimeDays:
      leadTimeDays !== null && leadTimeDays <= MAX_REORDER_DAYS
        ? leadTimeDays
        : null,
    cartonSize:
      cartonSize !== null && cartonSize <= MAX_REORDER_SETTING
        ? cartonSize
        : null,
    minimumOrder: Math.min(record.minimumOrder ?? 0, MAX_REORDER_SETTING),
  });
}

function toRow({ unitCostMinor, ...suggestion }: ReorderSuggestion): ReorderRow {
  return {
    ...suggestion,
    unitCost: unitCostMinor === null ? null : formatMoney(unitCostMinor),
  };
}
