import { env } from "@/lib/env";
import { createShopifyClient } from "@/modules/shopify";
import {
  findVariantByItem,
  findVariantsBySku,
  listLocations,
  listVariants,
} from "@/modules/shopify/catalog-read";
import { shopifyConfigFrom } from "@/modules/shopify/config";
import { readStockOfItems } from "@/modules/shopify/inventory-read";
import { createTransport } from "@/modules/shopify/transport";
import { parseSmokeArgs, runSmoke } from "./shopify-smoke-run";

try {
  const args = parseSmokeArgs(process.argv.slice(2));
  const send = createTransport(shopifyConfigFrom(env));
  const confirmed = await runSmoke(args, {
    client: createShopifyClient(send),
    catalog: {
      listVariants: (first) => listVariants(send, first),
      findVariantsBySku: (sku) => findVariantsBySku(send, sku),
      findVariantByItem: (id) => findVariantByItem(send, id),
      listLocations: async () =>
        (await listLocations(send)).filter((location) => location.active),
      readStockOfItems: (ids) => readStockOfItems(send, ids),
    },
    print: (line) => console.log(line),
  });
  if (!confirmed) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}
