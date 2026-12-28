export interface StockPosition {
  /** Such as gid://shopify/InventoryItem/1 */
  inventoryItemId: string;
  /** Such as gid://shopify/Location/1 */
  locationId: string;
}

export interface StockChange extends StockPosition {
  quantity: number;
  /** The number the user saw. Shopify refuses the change if it holds another one. */
  changeFromQuantity: number;
  /** A UUID. Send the same key again after `unknown` or `not_run`, and a new one after `rejected`. */
  idempotencyKey: string;
}

export interface StockReading {
  /** Negative when Shopify has oversold. */
  available: number;
  updatedAt: Date;
}

export type UnknownReason =
  | "timeout"
  | "network"
  | "server_error"
  | "unreadable_response"
  | "throttled"
  | "concurrent_request";

export type SetStockResult =
  /** The time is null when the new number equals the old one, because Shopify records nothing. */
  | { status: "applied"; changedAt: Date | null }
  | { status: "stale" }
  /** Shopify judged this line and refused it. */
  | { status: "rejected"; code: string }
  /** This attempt never ran. It says nothing about an earlier one with the same key. */
  | { status: "not_run"; code: string }
  | { status: "unknown"; reason: UnknownReason };

export interface ShopInfo {
  name: string;
  timeZone: string;
  /** The version that answered, which can differ from the one requested. */
  apiVersion: string;
  scopes: string[];
}

export interface ShopLocation {
  id: string;
  name: string;
  active: boolean;
}

export type StartImportResult =
  | { status: "started"; operationId: string }
  /** Shopify already runs as many bulk queries for this app as it allows. Try again later. */
  | { status: "busy" }
  | { status: "access_denied"; message: string }
  | { status: "rejected"; code: string }
  /** The query may be running. Start again with the same run ID to find it. */
  | { status: "unknown"; reason: UnknownReason };

export type UnfinishedImport =
  | { status: "running"; rowCount: number }
  | { status: "failed"; code: string }
  | { status: "cancelled" }
  /** Shopify keeps a result for seven days. */
  | { status: "expired" }
  | { status: "not_found" };

export type ImportStatus =
  | UnfinishedImport
  | {
      status: "completed";
      /** Shopify read the numbers between these two times. */
      startedAt: Date;
      completedAt: Date;
      /** Variants and stock levels together. */
      rowCount: number;
    };

export interface ImportedVariant {
  variantId: string;
  inventoryItemId: string;
  productId: string;
  /** Empty when Shopify has none. */
  sku: string;
  productTitle: string;
  variantTitle: string;
  tracked: boolean;
}

export interface ImportedLevel extends StockReading {
  /** Shopify writes a variant before its levels, but it can be in an earlier chunk. */
  variantId: string;
  locationId: string;
}

export interface ShopProduct {
  variants: ImportedVariant[];
  levels: ImportedLevel[];
}

export interface ImportChunk {
  status: "read";
  variants: ImportedVariant[];
  levels: ImportedLevel[];
  /** How many bytes of the file are done. Always the start of a line, or the end of the file. */
  position: number;
  fileSize: number;
  done: boolean;
}

export interface OrderRange {
  from: Date;
  /** Not included. */
  to: Date;
}

export interface ShopOrder {
  createdAt: Date;
  cancelled: boolean;
  lines: OrderLine[];
}

export interface OrderLine {
  /** Null for a custom item, and for a variant that was deleted. */
  variantId: string | null;
  /** Left after refunds and removals, so it can be 0. */
  units: number;
}

export interface ShopifyClient {
  getShop(): Promise<ShopInfo>;
  /** Null when the item does not exist or is not stocked at the location. */
  readStock(position: StockPosition): Promise<StockReading | null>;
  /** Throws only for invalid input. Every answer or failure from Shopify is a result. */
  setStock(change: StockChange): Promise<SetStockResult>;
  /** Null when the product does not exist. */
  readProduct(productId: string): Promise<ShopProduct | null>;
  /** Returns the webhook topics that were missing for this address and now exist. */
  createMissingWebhooks(url: string): Promise<string[]>;
  /** Includes inactive locations. */
  listLocations(): Promise<ShopLocation[]>;
  /**
   * Starts one bulk query per run. The same run ID, a UUID, returns the query it already
   * started. Two calls at the same moment can still start two.
   */
  startImport(runId: string): Promise<StartImportResult>;
  readImportStatus(operationId: string): Promise<ImportStatus>;
  /** Reads up to 500 rows from a position. Start at 0, then pass the last position returned. */
  readImportChunk(
    operationId: string,
    position: number,
  ): Promise<ImportChunk | UnfinishedImport>;
  /**
   * Every order created in the range, oldest first, with all its lines. Includes cancelled and
   * test orders. Shopify leaves out orders older than 60 days without saying so.
   * Throws a ShopifyError with the code ORDERS_SCOPE_MISSING or ORDERS_NOT_APPROVED when the
   * app may not read orders. Its message tells the user what to do.
   */
  readOrders(range: OrderRange): Promise<ShopOrder[]>;
}
