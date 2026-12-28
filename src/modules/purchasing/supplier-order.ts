import { z } from "zod";
import { requiredNoteSchema } from "./fields";
import type { SupplierReply } from "./purchase-order";
import type { Currency } from "./supplier";

// Anything that is not text gets the same answer as an unknown token.
const tokenSchema = z.string().catch("");

export const supplierLookupSchema = z
  .object({ token: tokenSchema })
  .catch({ token: "" });

export const supplierReplySchema = z.discriminatedUnion(
  "decision",
  [
    z.object({ token: tokenSchema, decision: z.literal("accepted") }),
    z.object({
      token: tokenSchema,
      decision: z.literal("declined"),
      reason: requiredNoteSchema,
    }),
  ],
  { error: "Choose to accept or to decline." },
);

export type SupplierReplyInput = z.output<typeof supplierReplySchema>;

/** What the browser sends. */
export type SupplierReplyBody =
  | { token: string; decision: "accepted" }
  | { token: string; decision: "declined"; reason: string };

/** All that a supplier may see. Amounts are decimal text, and times are ISO 8601 in UTC. */
export interface SupplierOrderView {
  number: string;
  supplierName: string;
  currency: Currency;
  createdAt: string;
  expiresAt: string;
  lines: {
    id: string;
    variant: { sku: string; productTitle: string; variantTitle: string };
    quantity: number;
    unitCost: string;
    lineTotal: string;
  }[];
  subtotal: string;
  freight: string;
  duty: string;
  total: string;
  /** Null while there is none. */
  reply: SupplierReply | null;
}
