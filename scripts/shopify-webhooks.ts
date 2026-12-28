import { parseArgs } from "node:util";
import { z } from "zod";
import { env } from "@/lib/env";
import { shopifyConfigFrom } from "@/modules/shopify/config";
import { createTransport } from "@/modules/shopify/transport";
import {
  createMissingWebhooks,
  listWebhooks,
} from "@/modules/shopify/webhook-subscriptions";

const urlSchema = z
  .url({
    protocol: /^https$/,
    error: "--url must be a public https address.",
  })
  .refine((url) => new URL(url).pathname === "/api/webhooks/shopify", {
    error: "--url must end in /api/webhooks/shopify.",
  });

try {
  const { values } = parseArgs({ options: { url: { type: "string" } } });
  const send = createTransport(shopifyConfigFrom(env));
  if (values.url !== undefined) {
    const url = urlSchema.safeParse(values.url);
    if (!url.success) throw new Error(url.error.issues[0]?.message);
    const created = await createMissingWebhooks(send, url.data);
    console.log(`Registered: ${created.join(", ") || "nothing, all exist"}`);
  }

  const webhooks = await listWebhooks(send);
  console.log(`Active webhooks: ${webhooks.length}`);
  for (const { topic, uri } of webhooks) console.log(`${topic} ${uri}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
}
