import type {
  SetStockResult,
  ShopifyClient,
  StockChange,
  StockPosition,
} from "@/modules/shopify/shopify-client";
import { parseStockChange } from "@/modules/shopify/stock-change";

export interface FakeStock extends StockPosition {
  available: number;
}

/** What happens to the next stock write instead of a normal answer. */
export type FakeFault =
  | "timeout_before_applying"
  | "timeout_after_applying"
  | "throttled"
  | "concurrent_request"
  | { rejected: string }
  /** The attempt never runs, so its key is neither looked up nor stored. */
  | { notRun: string };

// The real store recorded a level's time 3 to 4 seconds after the change itself.
const LEVEL_DELAY_MS = 3000;

interface Level {
  available: number;
  updatedAt: Date;
}

export class FakeShopify implements ShopifyClient {
  /** Every write received, including repeats and failures. */
  readonly writes: StockChange[] = [];
  /** How many times a number really changed. */
  appliedCount = 0;

  private readonly levels = new Map<string, Level>();
  private readonly answered = new Map<
    string,
    { input: string; result: SetStockResult }
  >();
  private readonly faults: FakeFault[] = [];

  constructor(
    stock: FakeStock[] = [],
    private readonly now: () => Date = () => new Date(),
  ) {
    for (const { available, ...position } of stock) {
      this.changeInShopify(position, available);
    }
  }

  /** Someone else changes the number, for example in the Shopify admin. */
  changeInShopify(position: StockPosition, available: number) {
    this.levels.set(levelKey(position), { available, updatedAt: this.now() });
  }

  failNextWrite(...faults: FakeFault[]) {
    this.faults.push(...faults);
  }

  async getShop() {
    return {
      name: "Fake store",
      timeZone: "Asia/Bangkok",
      apiVersion: "2026-10",
      scopes: ["read_products", "write_inventory", "read_locations"],
    };
  }

  async readStock(position: StockPosition) {
    const level = this.levels.get(levelKey(position));
    return level ? { ...level } : null;
  }

  async setStock(input: StockChange): Promise<SetStockResult> {
    const change = parseStockChange(input);
    this.writes.push(change);

    const fault = this.faults.shift();
    if (fault === "timeout_before_applying") return unknown("timeout");
    if (fault === "throttled") return unknown("throttled");
    if (fault === "concurrent_request") return unknown("concurrent_request");
    if (typeof fault === "object" && "notRun" in fault) {
      return { status: "not_run", code: fault.notRun };
    }

    const result = this.answer(
      change,
      typeof fault === "object" ? fault.rejected : undefined,
    );
    return fault === "timeout_after_applying" ? unknown("timeout") : result;
  }

  private answer(change: StockChange, rejection?: string): SetStockResult {
    const { idempotencyKey, ...line } = change;
    const input = JSON.stringify([
      line.inventoryItemId,
      line.locationId,
      line.quantity,
      line.changeFromQuantity,
    ]);

    const earlier = this.answered.get(idempotencyKey);
    if (earlier) {
      return earlier.input === input
        ? earlier.result
        : rejected("IDEMPOTENCY_KEY_PARAMETER_MISMATCH");
    }

    const result = rejection ? rejected(rejection) : this.apply(line);
    this.answered.set(idempotencyKey, { input, result });
    return result;
  }

  private apply(line: Omit<StockChange, "idempotencyKey">): SetStockResult {
    const level = this.levels.get(levelKey(line));
    if (!level) return rejected("INVALID_INVENTORY_ITEM");
    if (level.available !== line.changeFromQuantity) return { status: "stale" };
    if (level.available === line.quantity) {
      return { status: "applied", changedAt: null };
    }

    const updatedAt = this.now();
    this.levels.set(levelKey(line), { available: line.quantity, updatedAt });
    this.appliedCount += 1;
    return {
      status: "applied",
      changedAt: new Date(updatedAt.getTime() - LEVEL_DELAY_MS),
    };
  }
}

function levelKey({ inventoryItemId, locationId }: StockPosition) {
  return `${inventoryItemId} ${locationId}`;
}

function rejected(code: string): SetStockResult {
  return { status: "rejected", code };
}

function unknown(
  reason: Extract<SetStockResult, { status: "unknown" }>["reason"],
): SetStockResult {
  return { status: "unknown", reason };
}
