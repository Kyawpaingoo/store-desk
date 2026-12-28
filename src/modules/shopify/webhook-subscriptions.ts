import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import { ShopifyError } from "./shopify-error";
import type { ShopifyTransport } from "./transport";

export const WEBHOOK_TOPICS = [
  "INVENTORY_LEVELS_UPDATE",
  "PRODUCTS_CREATE",
  "PRODUCTS_UPDATE",
  "PRODUCTS_DELETE",
] as const;

export type WebhookTopic = (typeof WEBHOOK_TOPICS)[number];

const WEBHOOKS = graphql`
  query Webhooks {
    webhookSubscriptions(first: 100) {
      nodes {
        topic
        uri
      }
    }
  }
`;

const CREATE_WEBHOOK = graphql`
  mutation CreateWebhook($topic: WebhookSubscriptionTopic!, $uri: String!) {
    webhookSubscriptionCreate(
      topic: $topic
      webhookSubscription: { uri: $uri, format: JSON }
    ) {
      webhookSubscription {
        id
      }
      userErrors {
        message
      }
    }
  }
`;

const webhooksSchema = z.object({
  webhookSubscriptions: z.object({
    nodes: z.array(z.object({ topic: z.string(), uri: z.string() })),
  }),
});

const createSchema = z.object({
  webhookSubscriptionCreate: z.object({
    webhookSubscription: z.object({ id: z.string() }).nullable(),
    userErrors: z.array(z.object({ message: z.string() })),
  }),
});

export async function listWebhooks(send: ShopifyTransport) {
  const { data } = await send({
    document: WEBHOOKS,
    schema: webhooksSchema,
    kind: "read",
  });
  return data.webhookSubscriptions.nodes;
}

/** Returns the topics that had no subscription for this address. */
export async function createMissingWebhooks(
  send: ShopifyTransport,
  uri: string,
): Promise<WebhookTopic[]> {
  const existing = await listWebhooks(send);
  const missing = WEBHOOK_TOPICS.filter(
    (topic) =>
      !existing.some((webhook) => webhook.topic === topic && webhook.uri === uri),
  );

  for (const topic of missing) {
    const { data } = await send({
      document: CREATE_WEBHOOK,
      variables: { topic, uri },
      schema: createSchema,
      kind: "write",
    });
    const { webhookSubscription, userErrors } = data.webhookSubscriptionCreate;
    if (!webhookSubscription) {
      throw new ShopifyError(
        "WEBHOOK_REFUSED",
        `Shopify refused the ${topic} webhook: ${userErrors[0]?.message ?? "no reason given"}`,
      );
    }
  }
  return missing;
}
