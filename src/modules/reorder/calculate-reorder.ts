import type { Decimal } from "decimal.js";
import { ExactDecimal } from "./exact-decimal";
import type { MissingSetup, ReorderCalculated, ReorderResult } from "./reorder-result";

export type ReorderInput = {
  unitsSold28Days: number;
  safetyStock: number;
  coverDays: number;
  /** Added up over all active locations. Shopify allows a negative number. */
  available: number;
  onOrder: number;
  hasSupplier: boolean;
  leadTimeDays: number | null;
  cartonSize: number | null;
  minimumOrder: number;
};

const SALES_DAYS = 28;
const DISPLAY_DECIMALS = 10;

/** The largest safety stock, carton size or minimum order. */
export const MAX_REORDER_SETTING = 1_000_000;
/** The largest lead time or cover, in days. */
export const MAX_REORDER_DAYS = 3650;
// With the two limits above, every result stays a safe integer.
const MAX_STOCK_TOTAL = 1_000_000_000_000;

function assertWhole(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a whole number from ${min} to ${max}.`);
  }
}

function assertInputs(inputs: ReorderCalculated["inputs"]): void {
  assertWhole("unitsSold28Days", inputs.unitsSold28Days, 0, MAX_STOCK_TOTAL);
  assertWhole("safetyStock", inputs.safetyStock, 0, MAX_REORDER_SETTING);
  assertWhole("coverDays", inputs.coverDays, 0, MAX_REORDER_DAYS);
  assertWhole("available", inputs.available, -MAX_STOCK_TOTAL, MAX_STOCK_TOTAL);
  assertWhole("onOrder", inputs.onOrder, 0, MAX_STOCK_TOTAL);
  assertWhole("leadTimeDays", inputs.leadTimeDays, 0, MAX_REORDER_DAYS);
  assertWhole("cartonSize", inputs.cartonSize, 1, MAX_REORDER_SETTING);
  assertWhole("minimumOrder", inputs.minimumOrder, 0, MAX_REORDER_SETTING);
}

/**
 * Multiplies before dividing. Daily sales often repeats forever, and a rounded value times the days
 * could land just above a whole number, which `ceil` would turn into one unit too many.
 */
function stockForDays(unitsSold: number, days: number, safetyStock: number): Decimal {
  return new ExactDecimal(unitsSold)
    .times(days)
    .plus(new ExactDecimal(safetyStock).times(SALES_DAYS))
    .dividedBy(SALES_DAYS);
}

function forDisplay(value: Decimal): string {
  return value.toDecimalPlaces(DISPLAY_DECIMALS, ExactDecimal.ROUND_DOWN).toFixed();
}

export function calculateReorder(input: ReorderInput): ReorderResult {
  const { hasSupplier, leadTimeDays, cartonSize, ...known } = input;

  if (!hasSupplier || leadTimeDays === null || cartonSize === null) {
    const missing: MissingSetup[] = [];
    if (!hasSupplier) missing.push("supplier");
    if (leadTimeDays === null) missing.push("lead_time");
    if (cartonSize === null) missing.push("carton_size");
    return { status: "setup_needed", missing };
  }

  // Listed one by one, so that extra fields on the caller's object never reach the stored JSON.
  const inputs = {
    unitsSold28Days: known.unitsSold28Days,
    safetyStock: known.safetyStock,
    coverDays: known.coverDays,
    available: known.available,
    onOrder: known.onOrder,
    leadTimeDays,
    cartonSize,
    minimumOrder: known.minimumOrder,
  };
  assertInputs(inputs);

  const { unitsSold28Days, safetyStock, coverDays, minimumOrder } = inputs;
  const reorderPointExact = stockForDays(unitsSold28Days, leadTimeDays, safetyStock);
  const targetStockExact = stockForDays(unitsSold28Days, leadTimeDays + coverDays, safetyStock);
  const reorderPoint = reorderPointExact.ceil().toNumber();
  const targetStock = targetStockExact.ceil().toNumber();
  const stockPosition = inputs.available + inputs.onOrder;

  const steps = {
    status: "calculated" as const,
    inputs,
    dailySales: forDisplay(new ExactDecimal(unitsSold28Days).dividedBy(SALES_DAYS)),
    reorderPointUnrounded: forDisplay(reorderPointExact),
    targetStockUnrounded: forDisplay(targetStockExact),
    reorderPoint,
    targetStock,
    stockPosition,
  };
  const noOrder = { quantityBeforeCartons: null, cartons: null, suggested: 0 };

  if (stockPosition > reorderPoint) {
    return { ...steps, outcome: "above_reorder_point", needed: null, ...noOrder };
  }

  const needed = Math.max(0, targetStock - stockPosition);
  if (needed === 0) return { ...steps, outcome: "nothing_needed", needed, ...noOrder };

  const quantityBeforeCartons = Math.max(needed, minimumOrder);
  const cartons = new ExactDecimal(quantityBeforeCartons).dividedBy(cartonSize).ceil().toNumber();
  return {
    ...steps,
    outcome: "order",
    needed,
    quantityBeforeCartons,
    cartons,
    suggested: cartons * cartonSize,
  };
}
