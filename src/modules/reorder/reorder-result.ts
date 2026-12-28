import { z } from "zod";

const count = z.int().min(0);
const decimalText = z.string().regex(/^\d+(\.\d+)?$/);

export const missingSetupSchema = z.enum(["supplier", "lead_time", "carton_size"]);

const setupNeededSchema = z.object({
  status: z.literal("setup_needed"),
  missing: z.array(missingSetupSchema).min(1),
});

const calculatedSchema = z.object({
  status: z.literal("calculated"),
  inputs: z.object({
    unitsSold28Days: count,
    safetyStock: count,
    coverDays: count,
    available: z.int(),
    onOrder: count,
    leadTimeDays: count,
    cartonSize: z.int().min(1),
    minimumOrder: count,
  }),
  // These three are for display, cut to 10 decimals. The steps below never use them.
  dailySales: decimalText,
  reorderPointUnrounded: decimalText,
  targetStockUnrounded: decimalText,
  reorderPoint: count,
  targetStock: count,
  stockPosition: z.int(),
  outcome: z.enum(["above_reorder_point", "nothing_needed", "order"]),
  /** Null when the formula stopped before this step. */
  needed: count.nullable(),
  /** The larger of `needed` and the minimum order. Null when nothing is ordered. */
  quantityBeforeCartons: count.nullable(),
  cartons: count.nullable(),
  suggested: count,
});

export const reorderResultSchema = z.discriminatedUnion("status", [
  setupNeededSchema,
  calculatedSchema,
]);

export type MissingSetup = z.infer<typeof missingSetupSchema>;
export type ReorderSetupNeeded = z.infer<typeof setupNeededSchema>;
export type ReorderCalculated = z.infer<typeof calculatedSchema>;
export type ReorderResult = z.infer<typeof reorderResultSchema>;
