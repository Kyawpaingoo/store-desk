import "server-only";
import { env } from "@/lib/env";
import { shopifyConfigFrom } from "./config";
import { readStockAtLocation } from "./inventory-read";
import { writeStock } from "./inventory-write";
import { readShop } from "./shop-read";
import type { ShopifyClient } from "./shopify-client";
import { createTransport, type ShopifyTransport } from "./transport";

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
  };
}
