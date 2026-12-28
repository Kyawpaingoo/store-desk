import { z } from "zod";

export const ACTIVITY_TYPES = [
  "stock_applied",
  "stock_changed",
  "stock_reconciled",
  "stock_conflict",
  "conflict_resolved",
  "batch_saved",
  "import_completed",
  "import_failed",
] as const;

const cursorSchema = z
  .string()
  .transform((value) => value.split("_"))
  .pipe(z.tuple([z.iso.datetime(), z.uuid()]))
  // Year 0 is valid ISO 8601, but PostgreSQL refuses it.
  .refine(([createdAt]) => Date.parse(createdAt) > 0)
  .transform(([createdAt, id]) => ({ createdAt, id }));

/** An old or mistyped link shows the unfiltered feed instead of an error. */
export const activityQuerySchema = z.object({
  /** A user ID, or a source that is not a person. */
  by: z
    .union([z.uuid(), z.enum(["shopify", "system"])])
    .optional()
    .catch(undefined),
  type: z.enum(ACTIVITY_TYPES).optional().catch(undefined),
  sku: z
    .string()
    .trim()
    .max(100)
    // PostgreSQL text cannot hold this character.
    .refine((value) => !value.includes("\0"))
    .catch(""),
  before: cursorSchema.optional().catch(undefined),
});

export type ActivityQuery = z.output<typeof activityQuerySchema>;

const change = z.object({
  locationId: z.uuid(),
  fromQuantity: z.int(),
  toQuantity: z.int(),
});
const savedChange = change.extend({ batchId: z.uuid() });

/** What the code that records an event stores with it. */
export const activityDetailsSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stock_applied"), data: savedChange }),
  z.object({ type: z.literal("stock_changed"), data: change }),
  z.object({ type: z.literal("stock_reconciled"), data: change }),
  z.object({
    type: z.literal("stock_conflict"),
    data: savedChange.extend({ shopifyQuantity: z.int() }),
  }),
  z.object({
    type: z.literal("conflict_resolved"),
    data: savedChange
      .omit({ fromQuantity: true })
      .extend({ shopifyQuantity: z.int() }),
  }),
  z.object({
    type: z.literal("batch_saved"),
    data: z.object({ lines: z.int(), note: z.string().nullable() }),
  }),
  z.object({
    type: z.literal("import_completed"),
    data: z.object({ rowsRead: z.int(), rowsChanged: z.int() }),
  }),
  z.object({
    type: z.literal("import_failed"),
    data: z.object({ message: z.string() }),
  }),
]);

export type ActivityDetails = z.output<typeof activityDetailsSchema>;

export interface ActivityEntry {
  id: string;
  /** ISO 8601 in UTC. */
  createdAt: string;
  who: string;
  details: ActivityDetails;
  /** Null when the event is not about one variant. */
  variant: { sku: string; productTitle: string; variantTitle: string } | null;
  locationName: string | null;
  /** The save it belongs to. */
  batchId: string | null;
}

export interface ActivityPage {
  entries: ActivityEntry[];
  /** For the `before` parameter. Null on the last page. */
  nextCursor: string | null;
}
