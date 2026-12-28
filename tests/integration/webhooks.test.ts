import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/webhooks/shopify/route";
import { prisma } from "@/db/client";
import type { StockBatchLineStatus } from "@/db/generated/enums";
import type { ShopifyClient } from "@/modules/shopify/shopify-client";
import { FakeShopify } from "../support/fake-shopify";

const { shopify, SECRET } = vi.hoisted(() => {
  const SECRET = "webhook-test-secret";
  Object.assign(process.env, {
    SHOPIFY_STORE_DOMAIN: "example.myshopify.com",
    SHOPIFY_CLIENT_ID: "client-id",
    SHOPIFY_CLIENT_SECRET: SECRET,
    SHOPIFY_API_VERSION: "2026-10",
  });
  return { SECRET, shopify: { current: null as ShopifyClient | null } };
});
vi.mock("@/modules/shopify", () => ({
  getShopifyClient: () => shopify.current,
}));

// The database is shared with other test files, so every test makes its own IDs.
let nextNumber = 7_000_000_000;
let number: number;
let fake: FakeShopify;
let variantId: string;
let locationId: string;

const T1 = "2026-12-28T10:00:00-05:00";
const T2 = "2026-12-28T10:00:01-05:00";
const gid = (type: string, id = number) => `gid://shopify/${type}/${id}`;

function shopVariant(id = number) {
  return {
    variantId: gid("ProductVariant", id),
    inventoryItemId: gid("InventoryItem", id),
    productId: gid("Product"),
    sku: `HOOK-${id}`,
    productTitle: "Hook tee",
    variantTitle: "S",
    tracked: true,
  };
}

beforeEach(async () => {
  number = nextNumber;
  nextNumber += 10;
  fake = new FakeShopify();
  shopify.current = fake;
  fake.addLocations({ id: gid("Location"), name: "Hook", active: true });
  fake.addVariants(shopVariant());

  const location = await prisma.location.create({
    data: { shopifyLocationId: gid("Location"), name: "Hook", active: true },
  });
  const variant = await prisma.variant.create({
    data: {
      shopifyVariantId: gid("ProductVariant"),
      shopifyInventoryItemId: gid("InventoryItem"),
      shopifyProductId: gid("Product"),
      sku: "OLD",
      productTitle: "Old title",
      variantTitle: "S",
      tracked: true,
      stockLevels: {
        create: {
          locationId: location.id,
          available: 5,
          shopifyUpdatedAt: new Date(T1),
        },
      },
    },
  });
  variantId = variant.id;
  locationId = location.id;
});

afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => prisma.$disconnect());

function deliver(
  topic: string,
  payload: unknown,
  { id = randomUUID(), secret = SECRET, sent = JSON.stringify(payload) } = {},
) {
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify(payload))
    .digest("base64");
  return POST(
    new Request("http://localhost:3000/api/webhooks/shopify", {
      method: "POST",
      headers: {
        "X-Shopify-Topic": topic,
        "X-Shopify-Webhook-Id": id,
        "X-Shopify-Hmac-Sha256": signature,
      },
      body: sent,
    }),
  );
}

const stockPayload = (available: number | null, updatedAt = T2, item = number) => ({
  inventory_item_id: item,
  location_id: number,
  available,
  updated_at: updatedAt,
});

async function deliverStock(
  ...args: Parameters<typeof stockPayload>
) {
  const answer = await deliver("inventory_levels/update", stockPayload(...args));
  expect(answer.status).toBe(200);
}

async function stock(id = variantId) {
  const level = await prisma.stockLevel.findUnique({
    where: { variantId_locationId: { variantId: id, locationId } },
  });
  return level?.available ?? null;
}

const events = () =>
  prisma.activityEvent.findMany({ where: { entityId: variantId } });

test("a stock change is saved and recorded as Shopify's", async () => {
  await deliverStock(9);
  expect(await stock()).toBe(9);
  expect(await events()).toMatchObject([
    {
      type: "stock_changed",
      actorType: "shopify",
      actorId: null,
      data: { locationId, fromQuantity: 5, toQuantity: 9 },
    },
  ]);
});

test("the same delivery is applied once, also when both arrive together", async () => {
  const id = randomUUID();
  const send = () =>
    deliver("inventory_levels/update", stockPayload(9), { id });
  const answers = await Promise.all([send(), send(), send()]);
  await prisma.stockLevel.updateMany({
    where: { variantId },
    data: { available: 1, shopifyUpdatedAt: new Date(T1) },
  });
  answers.push(await send());

  expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
  expect(await stock()).toBe(1);
  expect(await events()).toHaveLength(1);
});

test("an older webhook does not replace a newer number", async () => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  await deliverStock(9, T2);
  await deliverStock(7, T1);
  expect(await stock()).toBe(9);
  expect(await events()).toHaveLength(1);
});

test.each([
  ["the same time", 0],
  ["a time with milliseconds in the same second", 700],
])("%s: the current number is read from Shopify", async (_name, ms) => {
  const storedAt = new Date(Date.parse(T1) + ms);
  await prisma.stockLevel.updateMany({
    where: { variantId },
    data: { shopifyUpdatedAt: storedAt },
  });
  const position = {
    inventoryItemId: gid("InventoryItem"),
    locationId: gid("Location"),
  };

  fake.changeInShopify(position, 3);
  await deliverStock(4, T1);
  expect(await stock()).toBe(3);
  expect(await events()).toMatchObject([
    { data: { fromQuantity: 5, toQuantity: 3 } },
  ]);

  await deliverStock(8, T2);
  expect(await stock()).toBe(8);
});

test("a wrong signature or changed body gives 401 and changes nothing", async () => {
  const id = randomUUID();
  const payload = stockPayload(9);
  const answers = [
    await deliver("inventory_levels/update", payload, { id, secret: "other" }),
    await deliver("inventory_levels/update", payload, {
      id,
      sent: JSON.stringify(stockPayload(99)),
    }),
  ];
  expect(answers.map(({ status }) => status)).toEqual([401, 401]);
  expect(await stock()).toBe(5);
  expect(
    await prisma.webhookReceipt.count({ where: { webhookId: id } }),
  ).toBe(0);
});

test("an unreadable payload is refused and leaves no receipt", async () => {
  const id = randomUUID();
  const answer = await deliver("inventory_levels/update", { a: 1 }, { id });
  expect(answer.status).toBe(400);
  expect(
    await prisma.webhookReceipt.count({ where: { webhookId: id } }),
  ).toBe(0);
});

test("a change that sets the same number is not recorded", async () => {
  await deliverStock(5);
  expect(await events()).toEqual([]);
});

test("an untracked number is ignored", async () => {
  await deliverStock(null);
  expect(await stock()).toBe(5);
});

test.each<[string, StockBatchLineStatus, boolean, number, number, number?]>([
  ["a save being sent", "sending", false, 9, 0],
  ["a save with a lost answer", "failed", true, 9, 0],
  ["another number than the save", "sending", false, 8, 1],
  ["a save that Shopify refused", "failed", false, 9, 1],
  ["an old save being sent", "sending", false, 9, 0, 2],
  ["an old save with a lost answer", "failed", true, 9, 1, 2],
])("%s: %s, unknown %s", async (_name, status, resultUnknown, sent, count, ageDays = 0) => {
  const user = await prisma.user.create({
    data: { name: "Hook", email: `hook-${number}@example.com` },
  });
  await prisma.stockBatch.create({
    data: {
      clientRequestId: randomUUID(),
      createdById: user.id,
      createdAt: new Date(Date.now() - ageDays * 86_400_000),
      lines: {
        create: {
          variantId,
          locationId,
          fromQuantity: 5,
          toQuantity: 9,
          status,
          resultUnknown,
          attempts: 1,
          claimedAt: status === "sending" ? new Date() : null,
          errorCode: status === "failed" ? "TIMEOUT" : null,
        },
      },
    },
  });

  await deliverStock(sent);
  expect(await stock()).toBe(sent);
  expect(await events()).toHaveLength(count);
});

test("a product webhook updates titles but never an existing number", async () => {
  fake.changeInShopify(
    { inventoryItemId: gid("InventoryItem"), locationId: gid("Location") },
    3,
  );
  await deliver("products/update", { id: number, title: "Payload title" });

  expect(
    await prisma.variant.findUnique({ where: { id: variantId } }),
  ).toMatchObject({ productTitle: "Hook tee", sku: `HOOK-${number}` });
  expect(await stock()).toBe(5);
});

test("a new variant arrives with its stock, and a removed one is retired", async () => {
  const added = number + 1;
  fake.removeVariant(gid("ProductVariant"));
  fake.addVariants(shopVariant(added));
  fake.changeInShopify(
    {
      inventoryItemId: gid("InventoryItem", added),
      locationId: gid("Location"),
    },
    12,
  );
  await deliver("products/update", { id: number });

  const [oldVariant, newVariant] = await prisma.variant.findMany({
    where: { shopifyProductId: gid("Product") },
    orderBy: { shopifyVariantId: "asc" },
  });
  expect(oldVariant?.deletedAt).not.toBeNull();
  expect(newVariant?.deletedAt).toBeNull();
  expect(await stock(newVariant?.id)).toBe(12);
});

test("a deleted product is retired without asking Shopify", async () => {
  const read = vi.spyOn(fake, "readProduct");
  await deliver("products/delete", { id: number });
  expect(read).not.toHaveBeenCalled();
  expect(
    (await prisma.variant.findUniqueOrThrow({ where: { id: variantId } }))
      .deletedAt,
  ).not.toBeNull();
});

test("a product that could not be read is applied when it is sent again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(fake, "readProduct").mockRejectedValueOnce(new Error("No answer"));
  const id = randomUUID();
  const send = () => deliver("products/update", { id: number }, { id });

  expect((await send()).status).toBe(500);
  expect((await send()).status).toBe(200);
  expect(
    await prisma.variant.findUnique({ where: { id: variantId } }),
  ).toMatchObject({ productTitle: "Hook tee" });
});
