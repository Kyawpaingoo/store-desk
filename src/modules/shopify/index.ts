import "server-only";
import { env } from "@/lib/env";
import { readImportStatus, startImport } from "./bulk-import";
import { listLocations } from "./catalog-read";
import { shopifyConfigFrom } from "./config";
import { readImportChunk } from "./import-chunk";
import { readProduct, readStockAtLocation } from "./inventory-read";
import { writeStock } from "./inventory-write";
import { readOrders } from "./order-read";
import { readShop } from "./shop-read";
import type { ShopifyClient } from "./shopify-client";
import { createTransport, type ShopifyTransport } from "./transport";
import { createMissingWebhooks } from "./webhook-subscriptions";

let client: ShopifyClient | undefined;

/** Throws an AppError that names the missing variables when Shopify is not set up. */
export function getShopifyClient(): ShopifyClient {
  client ??= createShopifyClient(createTransport(shopifyConfigFrom(env)));
  return client;
}

export function createShopifyClient(send: ShopifyTransport): ShopifyClient {
  return {
    getShop: () => readShop(send),
    readStock: (position) => readStockAtLocation(send, position),
    setStock: (change) => writeStock(send, change),
    readProduct: (productId) => readProduct(send, productId),
    createMissingWebhooks: (url) => createMissingWebhooks(send, url),
    listLocations: () => listLocations(send),
    startImport: (runId) => startImport(send, runId),
    readImportStatus: (operationId) => readImportStatus(send, operationId),
    readImportChunk: (operationId, position) =>
      readImportChunk(send, operationId, position),
    readOrders: (range) => readOrders(send, range),
  };
}
