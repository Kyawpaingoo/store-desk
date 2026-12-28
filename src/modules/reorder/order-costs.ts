import { applyRate } from "./rates";

export type OrderCostLine = { quantity: number; unitCostMinor: bigint };

export type OrderCostInput = {
  lines: readonly OrderCostLine[];
  freightMinor: bigint;
  /** A fraction: "0.05" is 5%. */
  dutyRate: string;
};

export type OrderLineCosts = {
  lineTotalMinor: bigint;
  freightShareMinor: bigint;
  dutyMinor: bigint;
};

export type OrderCosts = {
  /** In the order of the input lines. */
  lines: OrderLineCosts[];
  subtotalMinor: bigint;
  freightMinor: bigint;
  dutyMinor: bigint;
  totalMinor: bigint;
};

const ZERO = BigInt(0);
const ONE = BigInt(1);

function sum(values: readonly bigint[]): bigint {
  return values.reduce((total, value) => total + value, ZERO);
}

function assertNotNegative(value: bigint): void {
  if (value < ZERO) throw new RangeError("An amount cannot be negative.");
}

export function lineTotal(quantity: number, unitCostMinor: bigint): bigint {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new RangeError("A quantity must be a whole number from 0.");
  }
  assertNotNegative(unitCostMinor);
  return BigInt(quantity) * unitCostMinor;
}

/**
 * Shares freight by line value. The shares always add up to the freight, unless there are no lines.
 * When every line is worth 0 there is nothing to weigh by, so the lines share it equally.
 */
export function shareFreight(lineTotals: readonly bigint[], freightMinor: bigint): bigint[] {
  assertNotNegative(freightMinor);
  lineTotals.forEach(assertNotNegative);

  const hasValue = lineTotals.some((total) => total > ZERO);
  const weights = hasValue ? lineTotals : lineTotals.map(() => ONE);
  const totalWeight = sum(weights);

  const portions = weights.map((weight, index) => {
    const product = freightMinor * weight;
    return { index, share: product / totalWeight, remainder: product % totalWeight };
  });
  const leftover = Number(freightMinor - sum(portions.map((portion) => portion.share)));

  const linesWithLeftover = new Set(
    portions
      .toSorted((a, b) => {
        if (a.remainder === b.remainder) return a.index - b.index;
        return a.remainder > b.remainder ? -1 : 1;
      })
      .slice(0, leftover)
      .map((portion) => portion.index),
  );
  return portions.map(({ index, share }) => (linesWithLeftover.has(index) ? share + ONE : share));
}

export function calculateOrderCosts({ lines, freightMinor, dutyRate }: OrderCostInput): OrderCosts {
  const lineTotals = lines.map((line) => lineTotal(line.quantity, line.unitCostMinor));
  const freightShares = shareFreight(lineTotals, freightMinor);
  const costs = lineTotals.map((lineTotalMinor, index) => ({
    lineTotalMinor,
    freightShareMinor: freightShares[index],
    dutyMinor: applyRate(lineTotalMinor, dutyRate),
  }));

  const subtotalMinor = sum(lineTotals);
  const dutyMinor = sum(costs.map((line) => line.dutyMinor));
  return {
    lines: costs,
    subtotalMinor,
    freightMinor,
    dutyMinor,
    totalMinor: subtotalMinor + freightMinor + dutyMinor,
  };
}
