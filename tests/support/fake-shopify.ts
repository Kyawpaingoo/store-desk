import { BULK_QUERIES_OFF_MESSAGE } from "@/modules/shopify/bulk-import";
import { MAX_CHUNK_ROWS, readImportRows } from "@/modules/shopify/import-rows";
import { checkOrderRange, ordersInRange } from "@/modules/shopify/order-range";
import {
  type ORDER_ACCESS_MESSAGES,
  orderAccessError,
} from "@/modules/shopify/order-read";
import type {
  ImportStatus,
  ImportedVariant,
  OrderRange,
  SetStockResult,
  ShopLocation,
  ShopOrder,
  ShopifyClient,
  StartImportResult,
  StockChange,
  StockPosition,
  UnknownReason,
} from "@/modules/shopify/shopify-client";
import { ShopifyError } from "@/modules/shopify/shopify-error";
import { parseStockChange } from "@/modules/shopify/stock-change";
import { WEBHOOK_TOPICS } from "@/modules/shopify/webhook-subscriptions";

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

/** What happens to the next start of an import instead of a normal answer. */
export type FakeStartFault =
  | "timeout_before_starting"
  | "timeout_after_starting"
  | "busy"
  | "access_denied";

/** What happens to the next read of the orders instead of a normal answer. */
export type FakeOrderFault = keyof typeof ORDER_ACCESS_MESSAGES | UnknownReason;

export interface FakeImportPlan {
  /** How many status or chunk reads answer "running" first. */
  runningReads?: number;
  end?: "completed" | "cancelled" | "expired" | { failed: string };
}

interface FakeImport {
  runId: string;
  file: Buffer;
  rowCount: number;
  startedAt: Date;
  runningReads: number;
  end: NonNullable<FakeImportPlan["end"]>;
}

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

  /** How many bulk queries ran, which a repeated start must not increase. */
  startedImports = 0;

  /** Such as "PRODUCTS_CREATE https://example.com/api/webhooks/shopify". */
  readonly webhooks = new Set<string>();

  private readonly locations: ShopLocation[] = [];
  private readonly variants = new Map<string, ImportedVariant>();
  private readonly imports = new Map<string, FakeImport>();
  private readonly startFaults: FakeStartFault[] = [];
  private readonly chunkFaults: UnknownReason[] = [];
  private orders: ShopOrder[] = [];
  private readonly orderFaults: FakeOrderFault[] = [];
  private importPlan: FakeImportPlan = {};
  private readonly levels = new Map<string, Level>();
  private readonly answered = new Map<
    string,
    { input: string; result: SetStockResult }
  >();
  private readonly faults: FakeFault[] = [];

  constructor(
    stock: FakeStock[] = [],
    private readonly now: () => Date = () => new Date(),
    private readonly chunkRows = MAX_CHUNK_ROWS,
  ) {
    for (const { available, ...position } of stock) {
      this.changeInShopify(position, available);
    }
  }

  /**
   * Someone else changes the number, for example in the Shopify admin. An older time imitates
   * the real store, where a level's time can lag behind its number.
   */
  changeInShopify(
    position: StockPosition,
    available: number,
    updatedAt = this.now(),
  ) {
    this.levels.set(levelKey(position), { available, updatedAt });
  }

  addLocations(...locations: ShopLocation[]) {
    this.locations.push(...locations);
  }

  addVariants(...variants: ImportedVariant[]) {
    for (const variant of variants) {
      this.variants.set(variant.variantId, variant);
    }
  }

  /** Adds variants 1 to `count`, each stocked at every location added so far. */
  fillCatalog(count: number) {
    for (let number = 1; number <= count; number += 1) {
      const inventoryItemId = `gid://shopify/InventoryItem/${number}`;
      this.addVariants({
        variantId: `gid://shopify/ProductVariant/${number}`,
        inventoryItemId,
        productId: `gid://shopify/Product/${Math.ceil(number / 4)}`,
        sku: `SKU-${number}`,
        productTitle: `Café tee ${Math.ceil(number / 4)}`,
        variantTitle: `Size ${number % 4}`,
        tracked: true,
      });
      this.locations.forEach(({ id: locationId }, index) => {
        this.changeInShopify({ inventoryItemId, locationId }, number + index);
      });
    }
  }

  removeVariant(variantId: string) {
    this.variants.delete(variantId);
  }

  /** Replaces every order, for example after a refund. */
  setOrders(...orders: ShopOrder[]) {
    this.orders = structuredClone(orders);
  }

  failNextOrderRead(...faults: FakeOrderFault[]) {
    this.orderFaults.push(...faults);
  }

  planNextImport(plan: FakeImportPlan) {
    this.importPlan = plan;
  }

  failNextStart(...faults: FakeStartFault[]) {
    this.startFaults.push(...faults);
  }

  failNextChunk(...reasons: UnknownReason[]) {
    this.chunkFaults.push(...reasons);
  }

  failNextWrite(...faults: FakeFault[]) {
    this.faults.push(...faults);
  }

  async getShop() {
    return {
      name: "Fake store",
      timeZone: "Asia/Bangkok",
      apiVersion: "2026-10",
      scopes: [
        "read_products",
        "write_inventory",
        "read_locations",
        "read_orders",
      ],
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

  async readProduct(productId: string) {
    const variants = [...this.variants.values()].filter(
      (variant) => variant.productId === productId,
    );
    if (variants.length === 0) return null;
    const levels = variants.flatMap(({ variantId, inventoryItemId }) =>
      this.locations.flatMap(({ id: locationId }) => {
        const level = this.levels.get(levelKey({ inventoryItemId, locationId }));
        return level ? [{ variantId, locationId, ...level }] : [];
      }),
    );
    return { variants, levels };
  }

  async createMissingWebhooks(url: string) {
    const missing = WEBHOOK_TOPICS.filter(
      (topic) => !this.webhooks.has(`${topic} ${url}`),
    );
    missing.forEach((topic) => this.webhooks.add(`${topic} ${url}`));
    return missing;
  }

  async listLocations() {
    return this.locations.map((location) => ({ ...location }));
  }

  async startImport(runId: string): Promise<StartImportResult> {
    const fault = this.startFaults.shift();
    if (fault === "timeout_before_starting") {
      return { status: "unknown", reason: "timeout" };
    }
    for (const [operationId, { runId: earlier }] of this.imports) {
      if (earlier === runId) return { status: "started", operationId };
    }
    if (fault === "busy") return { status: "busy" };
    if (fault === "access_denied") {
      return { status: "access_denied", message: BULK_QUERIES_OFF_MESSAGE };
    }

    this.startedImports += 1;
    const operationId = `gid://shopify/BulkOperation/${this.startedImports}`;
    const { runningReads = 0, end = "completed" } = this.importPlan;
    this.importPlan = {};
    const rows = this.exportRows();
    this.imports.set(operationId, {
      runId,
      file: Buffer.from(rows.map((row) => `${JSON.stringify(row)}\n`).join("")),
      rowCount: rows.length,
      startedAt: this.now(),
      runningReads,
      end,
    });
    return fault === "timeout_after_starting"
      ? { status: "unknown", reason: "timeout" }
      : { status: "started", operationId };
  }

  async readImportStatus(operationId: string): Promise<ImportStatus> {
    const operation = this.imports.get(operationId);
    if (!operation) return { status: "not_found" };

    const { rowCount, startedAt, end } = operation;
    if (operation.runningReads > 0) {
      operation.runningReads -= 1;
      return { status: "running", rowCount: 0 };
    }
    if (typeof end === "object") return { status: "failed", code: end.failed };
    if (end !== "completed") return { status: end };
    return { status: "completed", startedAt, completedAt: startedAt, rowCount };
  }

  async readImportChunk(operationId: string, position: number) {
    const reason = this.chunkFaults.shift();
    if (reason) throw plannedFailure(reason);
    const status = await this.readImportStatus(operationId);
    if (status.status !== "completed") return status;

    const file = this.imports.get(operationId)?.file ?? Buffer.alloc(0);
    return readImportRows(file.subarray(position), {
      position,
      fileSize: file.length,
      maxRows: this.chunkRows,
    });
  }

  async readOrders(range: OrderRange) {
    checkOrderRange(range);
    const fault = this.orderFaults.shift();
    if (fault === "ORDERS_SCOPE_MISSING" || fault === "ORDERS_NOT_APPROVED") {
      throw orderAccessError(fault);
    }
    if (fault) throw plannedFailure(fault);
    return structuredClone(ordersInRange(this.orders, range)).sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    );
  }

  /** The rows as the real store writes them. */
  private exportRows() {
    return [...this.variants.values()].flatMap((variant) => [
      {
        id: variant.variantId,
        sku: variant.sku || null,
        title: variant.variantTitle,
        product: { id: variant.productId, title: variant.productTitle },
        inventoryItem: { id: variant.inventoryItemId, tracked: variant.tracked },
      },
      ...this.locations.flatMap(({ id: locationId }) => {
        const { inventoryItemId } = variant;
        const level = this.levels.get(levelKey({ inventoryItemId, locationId }));
        if (!level) return [];
        return {
          updatedAt: level.updatedAt.toISOString(),
          location: { id: locationId },
          quantities: [{ quantity: level.available }],
          __parentId: variant.variantId,
        };
      }),
    ]);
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

function plannedFailure(reason: UnknownReason) {
  return new ShopifyError(reason.toUpperCase(), "A planned failure.", { reason });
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
