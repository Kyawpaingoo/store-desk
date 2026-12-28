import { z } from "zod";
import type { StockSort } from "@/modules/stock/stock-query";

export type StockColumnId = StockSort | "status";
export type ColumnWidths = Partial<Record<StockColumnId, number>>;

interface WidthLimits {
  size: number;
  minSize: number;
  maxSize: number;
}

export const COLUMN_WIDTHS: Record<StockColumnId, WidthLimits> = {
  sku: { size: 230, minSize: 100, maxSize: 400 },
  product: { size: 210, minSize: 100, maxSize: 600 },
  variant: { size: 120, minSize: 90, maxSize: 600 },
  available: { size: 145, minSize: 100, maxSize: 240 },
  lastSynced: { size: 155, minSize: 120, maxSize: 300 },
  // The last column also takes the space that is left, so a user cannot resize it.
  status: { size: 210, minSize: 210, maxSize: 210 },
};

const storedSchema = z.record(z.string(), z.unknown());

/** Drops unknown columns and values that are not numbers, and applies the limits. */
export function cleanWidths(input: unknown): ColumnWidths {
  const stored = storedSchema.safeParse(input).data ?? {};
  const widths: ColumnWidths = {};

  for (const id of Object.keys(COLUMN_WIDTHS) as StockColumnId[]) {
    const width = stored[id];
    if (typeof width !== "number" || !Number.isFinite(width)) continue;
    const { minSize, maxSize } = COLUMN_WIDTHS[id];
    widths[id] = Math.min(maxSize, Math.max(minSize, Math.round(width)));
  }
  return widths;
}

export function parseWidths(stored: string | null): ColumnWidths {
  if (stored === null) return {};
  try {
    return cleanWidths(JSON.parse(stored));
  } catch {
    return {};
  }
}
