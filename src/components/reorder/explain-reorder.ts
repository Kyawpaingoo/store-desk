import { formatAmount, formatCount } from "@/components/format";
import type { ReorderCalculated } from "@/modules/reorder";

export interface ReorderStep {
  label: string;
  /** The formula with the real values. Null for a value that is not calculated. */
  formula: string | null;
  result: string;
}

// The calculation cuts these texts at 10 decimals. The steps themselves use the exact number.
const CUT_DECIMAL = /\.\d{10}$/;

function decimal(text: string) {
  return CUT_DECIMAL.test(text)
    ? `about ${formatAmount(text)}`
    : formatAmount(text);
}

/** Puts the stored values into words. Every number comes from the calculation itself. */
export function explainReorder(calculation: ReorderCalculated): ReorderStep[] {
  const { inputs, outcome, needed, quantityBeforeCartons, cartons } =
    calculation;
  const sold = formatCount(inputs.unitsSold28Days);
  const lead = formatCount(inputs.leadTimeDays);
  const cover = formatCount(inputs.coverDays);
  const safety = formatCount(inputs.safetyStock);
  const position = formatCount(calculation.stockPosition);
  const point = formatCount(calculation.reorderPoint);
  const target = formatCount(calculation.targetStock);
  const daily = decimal(calculation.dailySales);
  const isAbove = outcome === "above_reorder_point";

  const steps: ReorderStep[] = [
    { label: "Daily sales", formula: `${sold} sold / 28 days`, result: daily },
    {
      label: "Reorder point",
      formula: `${daily} a day × ${lead} days lead time + ${safety} safety stock = ${decimal(calculation.reorderPointUnrounded)}, rounded up`,
      result: point,
    },
    {
      label: "Target stock",
      formula: `${daily} a day × (${lead} days lead time + ${cover} days of cover) + ${safety} safety stock = ${decimal(calculation.targetStockUnrounded)}, rounded up`,
      result: target,
    },
    {
      label: "Stock position",
      formula: `${formatCount(inputs.available)} available + ${formatCount(inputs.onOrder)} on order`,
      result: position,
    },
    {
      label: "Is it time to order?",
      formula: isAbove
        ? `The position ${position} is above the reorder point ${point}`
        : `The position ${position} is not above the reorder point ${point}`,
      result: isAbove ? "No" : "Yes",
    },
  ];

  if (needed !== null) {
    steps.push({
      label: "Needed",
      formula: `${target} target stock − ${position} position, but not below 0`,
      result: formatCount(needed),
    });
  }
  if (quantityBeforeCartons !== null && cartons !== null && needed !== null) {
    const before = formatCount(quantityBeforeCartons);
    const size = formatCount(inputs.cartonSize);
    steps.push(
      {
        label: "At least the minimum order",
        formula: `The larger of ${formatCount(needed)} needed and ${formatCount(inputs.minimumOrder)} minimum order`,
        result: before,
      },
      {
        label: "Full cartons",
        formula: `${before} / ${size} in a carton, rounded up`,
        result: formatCount(cartons),
      },
    );
  }
  steps.push({
    label: "Suggested",
    formula:
      cartons === null
        ? null
        : `${formatCount(cartons)} cartons × ${formatCount(inputs.cartonSize)}`,
    result: formatCount(calculation.suggested),
  });
  return steps;
}
