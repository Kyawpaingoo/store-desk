import type {
  StockBatchLineStatus,
  StockBatchStatus,
} from "@/db/generated/enums";

export const BATCH_MAX_LINES = 200;
export const NOTE_MAX_LENGTH = 200;

export interface StockBatchLineView {
  id: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  locationName: string;
  fromQuantity: number;
  toQuantity: number;
  status: StockBatchLineStatus;
  /** What Shopify held when it refused the change. Null if there was never a conflict. */
  shopifyQuantity: number | null;
  /** Why the line failed. Null for every other status. */
  problem: string | null;
  /** The line that settled the conflict with another number. Null when Shopify's was kept. */
  replacement: {
    batchId: string;
    toQuantity: number;
    status: StockBatchLineStatus;
  } | null;
}

export interface StockBatchView {
  id: string;
  status: StockBatchStatus;
  note: string | null;
  createdAt: string;
  createdBy: string;
  /** Whether this user may continue the batch and retry its lines. */
  canProcess: boolean;
  lines: StockBatchLineView[];
}

export interface StockBatchSummary extends Omit<
  StockBatchView,
  "canProcess" | "lines"
> {
  counts: Partial<Record<StockBatchLineStatus, number>>;
}
