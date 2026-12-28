import { env } from "@/lib/env";
import { createShopifyClient } from "@/modules/shopify";
import { shopifyConfigFrom } from "@/modules/shopify/config";
import {
  ORDERS_SCOPE,
  REQUIRED_SCOPES,
  findMissingScopes,
} from "@/modules/shopify/scopes";
import { createTransport } from "@/modules/shopify/transport";

try {
  const send = createTransport(shopifyConfigFrom(env));
  const shopify = createShopifyClient(send);
  const shop = await shopify.getShop();
  const missing = findMissingScopes(shop.scopes);

  console.log(`Store: ${shop.name}`);
  console.log(`API version: ${shop.apiVersion}`);
  console.log(`Granted scopes: ${shop.scopes.join(", ")}`);
  if (missing.length > 0) {
    console.error(
      `Missing scopes: ${missing.join(", ")}. Release a new app version with them, then approve it in the store admin.`,
    );
    process.exitCode = 1;
  } else {
    console.log(`All ${REQUIRED_SCOPES.length} required scopes are granted.`);
  }

  if (shop.scopes.includes(ORDERS_SCOPE)) {
    const to = new Date();
    const from = new Date(to.getTime() - 28 * 24 * 60 * 60 * 1000);
    const orders = await shopify.readOrders({ from, to });
    const cancelled = orders.filter((order) => order.cancelled).length;
    console.log(
      `Orders in the last 28 days: ${orders.length}, of which ${cancelled} cancelled.`,
    );
  } else {
    console.log(
      `Without ${ORDERS_SCOPE}, only the sales history does not work. See stage 9 of docs/guides/shopify-setup.md.`,
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}
