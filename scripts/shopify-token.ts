import { env } from "@/lib/env";
import { createShopifyClient } from "@/modules/shopify";
import { shopifyConfigFrom } from "@/modules/shopify/config";
import { REQUIRED_SCOPES, findMissingScopes } from "@/modules/shopify/scopes";
import { createTransport } from "@/modules/shopify/transport";

try {
  const send = createTransport(shopifyConfigFrom(env));
  const shop = await createShopifyClient(send).getShop();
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
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}
