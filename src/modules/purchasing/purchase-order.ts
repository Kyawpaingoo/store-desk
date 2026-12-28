import { z } from "zod";
import type { PurchaseOrderStatus } from "@/db/generated/enums";
import type { ReorderCalculated } from "@/modules/reorder";
import { moneySchema, percentSchema, wholeNumberSchema } from "./fields";
import type { Currency, VariantLabel } from "./supplier";

export type { PurchaseOrderStatus };

export const ORDER_MAX_LINES = 200;
export const ORDER_MAX_QUANTITY = 1_000_000;

const quantitySchema = wholeNumberSchema(1, ORDER_MAX_QUANTITY);
const versionSchema = z.int32().min(1);

const allDifferent = (ids: string[]) => new Set(ids).size === ids.length;

export const newPurchaseOrdersSchema = z.strictObject({
  /** The same ID always gives the same orders. */
  clientRequestId: z.uuid(),
  lines: z
    .array(
      z.strictObject({
        variantId: z.uuid(),
        /** The preferred supplier that the user saw. */
        supplierId: z.uuid(),
        quantity: quantitySchema,
      }),
    )
    .min(1, "Choose at least one variant.")
    .max(ORDER_MAX_LINES, `Choose at most ${ORDER_MAX_LINES} variants.`)
    .refine((lines) => allDifferent(lines.map(({ variantId }) => variantId)), {
      error: "A variant appears twice.",
    }),
});

export const purchaseOrderChangeSchema = z.strictObject({
  version: versionSchema,
  freight: moneySchema,
  dutyPercent: percentSchema,
  /** A line that is left out is removed. */
  lines: z
    .array(z.strictObject({ id: z.uuid(), quantity: quantitySchema }))
    .min(1, "An order needs at least one line.")
    .max(ORDER_MAX_LINES)
    .refine((lines) => allDifferent(lines.map(({ id }) => id)), {
      error: "A line appears twice.",
    }),
});

export const purchaseOrderSubmitSchema = z.strictObject({
  version: versionSchema,
});

export type NewPurchaseOrders = z.output<typeof newPurchaseOrdersSchema>;
export type PurchaseOrderChange = z.output<typeof purchaseOrderChangeSchema>;

/** What the browser sends. */
export type NewPurchaseOrdersBody = z.input<typeof newPurchaseOrdersSchema>;
export type PurchaseOrderChangeBody = z.input<typeof purchaseOrderChangeSchema>;
export type PurchaseOrderSubmitBody = z.input<typeof purchaseOrderSubmitSchema>;

/** The answer of POST /api/purchase-orders. */
export interface NewPurchaseOrdersAnswer {
  orders: { id: string; number: string; supplierName: string }[];
}

/** Amounts are decimal text in the currency of the order. Times are ISO 8601 in UTC. */
export interface PurchaseOrderSummary {
  id: string;
  number: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  currency: Currency;
  total: string;
  lineCount: number;
  createdBy: string;
  createdAt: string;
}

export interface PurchaseOrderLineView {
  id: string;
  variant: VariantLabel;
  quantity: number;
  unitCost: string;
  lineTotal: string;
  freightShare: string;
  duty: string;
  /** The calculation from when the order was created. */
  suggestion: ReorderCalculated;
}

export interface ConvertedTotal {
  currency: Currency;
  /** Both are null when there is no rate. */
  amount: string | null;
  rate: string | null;
}

export interface PurchaseOrderDetails extends PurchaseOrderSummary {
  /** Goes up with every change. Send it back with the next one. */
  version: number;
  supplierId: string;
  createdById: string;
  submittedAt: string | null;
  subtotal: string;
  freight: string;
  /** Such as "5" for 5%. */
  dutyPercent: string;
  duty: string;
  lines: PurchaseOrderLineView[];
  /** In the two other currencies. A draft uses the rates of now, and later the saved ones count. */
  converted: ConvertedTotal[];
}
