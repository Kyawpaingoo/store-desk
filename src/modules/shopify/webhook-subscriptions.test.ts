import { afterEach, expect, test, vi } from "vitest";
import { config, json, stubShopify } from "../../../tests/support/shopify-http";
import { createTransport } from "./transport";
import { createMissingWebhooks, WEBHOOK_TOPICS } from "./webhook-subscriptions";

const URL = "https://app.example/api/webhooks/shopify";

afterEach(() => vi.unstubAllGlobals());

const existing = (nodes: { topic: string; uri: string }[]) => () =>
  json({ data: { webhookSubscriptions: { nodes } } });
const created = () =>
  json({
    data: {
      webhookSubscriptionCreate: {
        webhookSubscription: { id: "gid://shopify/WebhookSubscription/1" },
        userErrors: [],
      },
    },
  });

test("only the topics missing for this address are created", async () => {
  const { calls } = stubShopify([
    existing([
      { topic: "PRODUCTS_CREATE", uri: URL },
      { topic: "PRODUCTS_UPDATE", uri: URL },
      { topic: "PRODUCTS_DELETE", uri: "https://old.example/hook" },
    ]),
    created,
    created,
  ]);

  expect(await createMissingWebhooks(createTransport(config), URL)).toEqual([
    "INVENTORY_LEVELS_UPDATE",
    "PRODUCTS_DELETE",
  ]);
  expect(calls.slice(1).map(({ body }) => JSON.parse(body).variables)).toEqual([
    { topic: "INVENTORY_LEVELS_UPDATE", uri: URL },
    { topic: "PRODUCTS_DELETE", uri: URL },
  ]);
});

test("nothing is created when every topic exists", async () => {
  const { calls } = stubShopify([
    existing(WEBHOOK_TOPICS.map((topic) => ({ topic, uri: URL }))),
  ]);
  expect(await createMissingWebhooks(createTransport(config), URL)).toEqual([]);
  expect(calls).toHaveLength(1);
});

test("a refusal is an error", async () => {
  stubShopify([
    existing([]),
    () =>
      json({
        data: {
          webhookSubscriptionCreate: {
            webhookSubscription: null,
            userErrors: [{ message: "Address is invalid" }],
          },
        },
      }),
  ]);
  await expect(
    createMissingWebhooks(createTransport(config), URL),
  ).rejects.toMatchObject({ code: "WEBHOOK_REFUSED" });
});
