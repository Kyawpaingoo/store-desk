import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { getShopifyClient } from "@/modules/shopify";
import { runImportCheck } from "./shopify-import-check-run";

try {
  await runImportCheck({
    client: getShopifyClient(),
    runId: randomUUID(),
    wait: sleep,
    print: (line) => console.log(line),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}
