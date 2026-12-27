import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import type { StockQuery, StockRow, StockSort } from "./stock-query";

type CursorValue = string | number | null;

export interface StockCursor {
  value: CursorValue;
  id: string;
}

const textValue = z.string().refine((value) => !value.includes("\0"));

const valueSchemas: Record<StockSort, z.ZodType<CursorValue>> = {
  sku: textValue,
  product: textValue,
  variant: textValue,
  available: z.int32().nullable(),
  lastSynced: z.iso
    .datetime()
    // Year 0 is valid ISO 8601, but PostgreSQL refuses it.
    .refine((value) => Date.parse(value) > 0)
    .nullable(),
};

const sortValues: Record<StockSort, (row: StockRow) => CursorValue> = {
  sku: (row) => row.sku,
  product: (row) => row.productTitle,
  variant: (row) => row.variantTitle,
  available: (row) => (row.tracked ? row.available : null),
  lastSynced: (row) => row.lastSyncedAt,
};

function listKey({ location, search, maxQuantity, sort, direction }: StockQuery) {
  return createHash("sha256")
    .update(
      JSON.stringify([location, search, maxQuantity ?? null, sort, direction]),
    )
    .digest("base64url")
    .slice(0, 16);
}

export function encodeCursor(query: StockQuery, row: StockRow) {
  const content = [listKey(query), sortValues[query.sort](row), row.variantId];
  return Buffer.from(JSON.stringify(content)).toString("base64url");
}

export function decodeCursor(query: StockQuery): StockCursor | null {
  if (query.cursor === undefined) return null;

  const schema = z.tuple([
    z.literal(listKey(query)),
    valueSchemas[query.sort],
    z.uuid(),
  ]);
  const result = schema.safeParse(parseJson(query.cursor));
  if (!result.success) {
    throw new AppError(
      400,
      "INVALID_CURSOR",
      "This page link does not match the list. Load the list again.",
      { cursor: "Does not match the location, filters or sort order." },
    );
  }

  const [, value, id] = result.data;
  return { value, id };
}

function parseJson(cursor: string): unknown {
  try {
    return JSON.parse(Buffer.from(cursor, "base64url").toString());
  } catch {
    return undefined;
  }
}
