import { z } from "zod";
import { AppError, parseInput } from "@/lib/errors";
import { handleRoute } from "@/lib/route";
import { assertShopifySignature } from "@/modules/shopify/webhook-signature";
import { receiveWebhook } from "@/modules/webhooks/receive-webhook";

const webhookSchema = z.object({
  id: z.string().min(1).max(200),
  topic: z.string().min(1).max(200),
});

export const POST = handleRoute(async (request) => {
  const body = new Uint8Array(await request.arrayBuffer());
  assertShopifySignature(body, request.headers);
  const webhook = parseInput(webhookSchema, {
    id: request.headers.get("X-Shopify-Webhook-Id"),
    topic: request.headers.get("X-Shopify-Topic"),
  });

  await receiveWebhook(webhook, parseBody(body));
  return new Response(null, { status: 200 });
});

function parseBody(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new AppError(400, "INVALID_INPUT", "The body is not valid JSON.");
  }
}
