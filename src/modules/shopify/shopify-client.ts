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

export interface ShopifyClient {
  getShop(): Promise<ShopInfo>;
  /** Null when the item does not exist or is not stocked at the location. */
  readStock(position: StockPosition): Promise<StockReading | null>;
  /** Throws only for invalid input. Every answer or failure from Shopify is a result. */
  setStock(change: StockChange): Promise<SetStockResult>;
}
