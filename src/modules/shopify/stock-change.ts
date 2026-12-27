import { z } from "zod";
import type { StockChange } from "./shopify-client";

export const MAX_QUANTITY = 1_000_000;

export const inventoryItemIdSchema = z
  .string()
  .regex(/^gid:\/\/shopify\/InventoryItem\/\d+$/);
export const locationIdSchema = z
  .string()
  .regex(/^gid:\/\/shopify\/Location\/\d+$/);

const stockChangeSchema = z.strictObject({
  inventoryItemId: inventoryItemIdSchema,
  locationId: locationIdSchema,
  quantity: z.int().min(0).max(MAX_QUANTITY),
  changeFromQuantity: z.int32(),
  idempotencyKey: z.uuid(),
});

export function parseStockChange(input: StockChange): StockChange {
  const result = stockChangeSchema.safeParse(input);
  if (result.success) return result.data;

  const fields = result.error.issues.map((issue) => issue.path.join("."));
  throw new Error(
    `Invalid stock change: ${fields.filter(Boolean).join(", ") || "expected one line"}`,
  );
}
