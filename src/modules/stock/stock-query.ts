import { z } from "zod";

export const STOCK_PAGE_SIZE = 200;
export const STOCK_SEARCH_MAX_LENGTH = 100;

export const STOCK_SORTS = [
  "sku",
  "product",
  "variant",
  "available",
  "lastSynced",
] as const;
export const SORT_DIRECTIONS = ["asc", "desc"] as const;

export type StockSort = (typeof STOCK_SORTS)[number];
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export const stockQuerySchema = z.object({
  location: z.uuid("Choose a location."),
  search: z
    .string()
    .trim()
    .max(
      STOCK_SEARCH_MAX_LENGTH,
      `Search for ${STOCK_SEARCH_MAX_LENGTH} characters or fewer.`,
    )
    // PostgreSQL text cannot hold this character.
    .refine((value) => !value.includes("\0"), "Remove the invalid character.")
    .default(""),
  maxQuantity: z
    .string()
    .regex(/^-?\d+$/, "Enter a whole number.")
    .transform(Number)
    .pipe(z.int32("This number is too large."))
    .optional(),
  sort: z.enum(STOCK_SORTS).default("product"),
  direction: z.enum(SORT_DIRECTIONS).default("asc"),
  cursor: z.string().optional(),
});

export type StockQuery = z.output<typeof stockQuerySchema>;

export interface StockRow {
  variantId: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  tracked: boolean;
  /** Null when the variant has no stock level at the location. */
  available: number | null;
  /** ISO 8601 in UTC. Null when the variant has no stock level at the location. */
  lastSyncedAt: string | null;
}

export interface StockPage {
  rows: StockRow[];
  nextCursor: string | null;
}

export interface StockLocation {
  id: string;
  name: string;
}
