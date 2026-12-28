import { z } from "zod";
import { MAX_QUANTITY } from "@/modules/shopify/stock-change";
import { BATCH_MAX_LINES, NOTE_MAX_LENGTH } from "./stock-batch";

const quantitySchema = z.int().min(0).max(MAX_QUANTITY);

const lineSchema = z
  .strictObject({
    variantId: z.uuid(),
    locationId: z.uuid(),
    fromQuantity: z.int32(),
    toQuantity: quantitySchema,
  })
  .refine(({ fromQuantity, toQuantity }) => fromQuantity !== toQuantity, {
    error: "The new number is the same as the old one.",
  });

export const newBatchSchema = z.strictObject({
  clientRequestId: z.uuid(),
  note: z.string().trim().max(NOTE_MAX_LENGTH).nullable(),
  lines: z
    .array(lineSchema)
    .min(1)
    .max(BATCH_MAX_LINES)
    .refine(
      (lines) =>
        new Set(lines.map((line) => `${line.variantId}:${line.locationId}`))
          .size === lines.length,
      { error: "A variant appears twice at the same location." },
    ),
});

export type NewBatch = z.output<typeof newBatchSchema>;

export const resolutionSchema = z.strictObject({
  /** Null keeps the number that Shopify has. */
  quantity: quantitySchema.nullable(),
});
