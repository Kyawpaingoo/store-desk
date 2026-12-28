import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/notifications/route";
import { POST as READ } from "@/app/api/notifications/read/route";
import { prisma } from "@/db/client";
import type { NotificationList } from "@/modules/activity/notification";
import { decidePurchaseOrder } from "@/modules/purchasing/order-decisions";
import { submitPurchaseOrder } from "@/modules/purchasing/purchase-order-write";
import { createSupplierLink } from "@/modules/purchasing/supplier-link";
import { replyToOrder } from "@/modules/purchasing/supplier-reply";
import { createBatch } from "@/modules/stock-batches/batch-create";
import { processBatch, retryBatch } from "@/modules/stock-batches/batch-process";
import { resolveLine } from "@/modules/stock-batches/batch-resolve";
import { FakeShopify } from "../support/fake-shopify";
import { createDraft, eventsOf } from "../support/orders";
import { signInAs } from "../support/session";
import { createVariant } from "../support/variants";

const APP_URL = "http://localhost:3000";

const { requestHeaders, shopify } = vi.hoisted(() => ({
  requestHeaders: { current: new Headers() },
  shopify: { current: null as unknown },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));
vi.mock("@/modules/shopify", () => ({ getShopifyClient: () => shopify.current }));

type Session = Awaited<ReturnType<typeof signInAs>>;
let staff: Session;
let approver: Session;
let other: Session;
let fake: FakeShopify;

const markRead = (body: unknown, origin = APP_URL) =>
  READ(
    new Request(`${APP_URL}/api/notifications/read`, {
      method: "POST",
      headers: { origin },
      body: JSON.stringify(body),
    }),
  );
const get = () => GET(new Request(`${APP_URL}/api/notifications`));

async function listOf({ headers }: Session) {
  requestHeaders.current = headers;
  const response = await get();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return (await response.json()) as NotificationList;
}

const about = async (session: Session, orderId: string) =>
  (await listOf(session)).items.filter(({ order }) => order?.id === orderId);

beforeAll(async () => {
  staff = await signInAs("staff", "Notify staff");
  approver = await signInAs("manager", "Notify approver");
  other = await signInAs("manager", "Notify other");
});
beforeEach(async () => {
  await prisma.notification.deleteMany();
  fake = new FakeShopify();
  shopify.current = fake;
});
afterAll(() => prisma.$disconnect());

describe("orders", () => {
  test("a submitted order is told to every manager except its creator", async () => {
    const own = await createDraft(approver.user.id);
    await submitPurchaseOrder(approver.user, own.id, 1);
    expect(await about(approver, own.id)).toEqual([]);
    expect(await about(staff, own.id)).toEqual([]);
    expect(await about(other, own.id)).toEqual([
      {
        id: expect.any(String),
        type: "order_submitted",
        createdAt: expect.any(String),
        read: false,
        who: "Notify approver",
        order: { id: own.id, number: own.number },
        batchId: null,
        note: null,
        conflicts: null,
      },
    ]);
  });

  test("a decision is told to the creator, and a reply also to the approving manager", async () => {
    const { id, supplier } = await createDraft(staff.user.id);
    await submitPurchaseOrder(staff.user, id, 1);
    await decidePurchaseOrder(other.user, id, "reject", { version: 2, note: "Too many" });
    await submitPurchaseOrder(staff.user, id, 3);
    await decidePurchaseOrder(approver.user, id, "approve", { version: 4, note: null });
    const { url } = await createSupplierLink(other.user, id, 5);
    await replyToOrder({
      token: url.split("#")[1],
      decision: "declined",
      reason: "Sold out",
    });

    const seen = async (session: Session) =>
      (await about(session, id)).map(({ type, who, note }) => [type, who, note]);
    const reply = ["order_declined", supplier.name, "Sold out"];
    const submission = ["order_submitted", "Notify staff", null];
    expect(await seen(staff)).toEqual([
      reply,
      ["order_approved", "Notify approver", null],
      ["order_rejected", "Notify other", "Too many"],
    ]);
    expect(await seen(approver)).toEqual([reply, submission, submission]);
    expect(await seen(other)).toEqual([submission, submission]);
  });

  test("a refused change tells nobody", async () => {
    const { id } = await createDraft(staff.user.id);
    await expect(submitPurchaseOrder(staff.user, id, 9)).rejects.toMatchObject({ status: 409 });
    expect(await eventsOf(id)).toEqual([]);
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe("a save that finishes with conflicts", () => {
  async function saveLines(count: number) {
    const location = await prisma.location.create({
      data: {
        shopifyLocationId: `gid://shopify/Location/${Date.now()}${Math.floor(Math.random() * 1000)}`,
        name: "Notify place",
        active: true,
      },
    });
    const places = await Promise.all(
      Array.from({ length: count }, async () => {
        const variant = await createVariant();
        await prisma.stockLevel.create({
          data: {
            variantId: variant.id,
            locationId: location.id,
            available: 40,
            shopifyUpdatedAt: new Date(0),
          },
        });
        const position = {
          inventoryItemId: variant.shopifyInventoryItemId,
          locationId: location.shopifyLocationId,
        };
        fake.changeInShopify(position, 40);
        return { variantId: variant.id, position };
      }),
    );
    const { batch } = await createBatch(staff.user, {
      clientRequestId: randomUUID(),
      note: null,
      lines: places.map(({ variantId }) => ({
        variantId, locationId: location.id, fromQuantity: 40, toQuantity: 50,
      })),
    });
    return { id: batch.id, places };
  }

  const reports = async (batchId: string) =>
    (await eventsOf(batchId)).filter(({ type }) => type === "batch_finished_with_conflicts");

  test("is told once to the person who saved it, also when a manager continues", async () => {
    const { id, places } = await saveLines(3);
    places.slice(1).forEach(({ position }) => fake.changeInShopify(position, 37));
    await Promise.all(
      Array.from({ length: 4 }, () => processBatch(approver.user, id)),
    );
    await processBatch(approver.user, id);

    expect(await reports(id)).toHaveLength(1);
    expect((await listOf(staff)).items).toMatchObject([
      {
        type: "batch_finished_with_conflicts",
        who: "Notify staff",
        batchId: id,
        order: null,
        conflicts: 2,
      },
    ]);
    expect((await listOf(approver)).items).toEqual([]);
  });

  test("is not told again when a retry completes the save a second time", async () => {
    const { id, places } = await saveLines(2);
    fake.changeInShopify(places[0].position, 37);
    fake.changeInShopify(places[1].position, 37);
    vi.spyOn(fake, "setStock").mockResolvedValueOnce({
      status: "rejected", code: "INVALID_LOCATION",
    });
    const first = await processBatch(staff.user, id);
    expect(first.lines.map(({ status }) => status).toSorted()).toEqual(["conflict", "failed"]);

    await retryBatch(staff.user, id);
    const second = await processBatch(staff.user, id);
    expect(second.lines.map(({ status }) => status)).toEqual(["conflict", "conflict"]);
    expect(await reports(id)).toHaveLength(1);
  });

  test("is told when the first conflict comes with a retry", async () => {
    const { id, places } = await saveLines(1);
    fake.failNextWrite({ rejected: "INVALID_LOCATION" });
    await processBatch(staff.user, id);
    expect(await reports(id)).toEqual([]);

    fake.changeInShopify(places[0].position, 37);
    await retryBatch(staff.user, id);
    await processBatch(staff.user, id);
    expect(await reports(id)).toHaveLength(1);
  });

  test("a new conflict while resolving belongs to the new save", async () => {
    const { id, places } = await saveLines(1);
    fake.changeInShopify(places[0].position, 37);
    const { lines } = await processBatch(staff.user, id);
    fake.changeInShopify(places[0].position, 35);
    const resolved = await resolveLine(approver.user, lines[0].id, 50);

    const newBatchId = resolved.lines[0].replacement?.batchId ?? "";
    expect(await reports(id)).toHaveLength(1);
    expect(await reports(newBatchId)).toMatchObject([
      { notifications: [{ userId: approver.user.id }] },
    ]);
  });

  test("a save without conflicts is not told", async () => {
    const { id } = await saveLines(1);
    await processBatch(staff.user, id);
    expect(await reports(id)).toEqual([]);
  });
});

describe("the list", () => {
  async function fill(count: number) {
    const events = await prisma.activityEvent.createManyAndReturn({
      data: Array.from({ length: count }, (_, index) => ({
        actorType: "user" as const,
        actorId: staff.user.id,
        type: "batch_finished_with_conflicts" as const,
        entityType: "stock_batch" as const,
        entityId: randomUUID(),
        data: { conflicts: index + 1 },
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
      })),
    });
    await prisma.notification.createMany({
      data: events.map(({ id }) => ({ eventId: id, userId: staff.user.id })),
    });
  }

  test("holds the newest 20 and counts every unread one", async () => {
    await fill(22);
    const { unread, items } = await listOf(staff);
    expect(unread).toBe(22);
    expect(items.map(({ conflicts }) => conflicts)).toEqual(
      Array.from({ length: 20 }, (_, index) => 22 - index),
    );
  });

  test("marks only the user's own as read", async () => {
    await fill(3);
    const { items } = await listOf(staff);
    const ids = items.slice(0, 2).map(({ id }) => id);

    requestHeaders.current = other.headers;
    expect(await (await markRead({ ids })).json()).toEqual({ unread: 0, items: [] });
    expect((await listOf(staff)).unread).toBe(3);

    const answer = (await (await markRead({ ids })).json()) as NotificationList;
    expect(answer.unread).toBe(1);
    expect(answer.items.map(({ read }) => read)).toEqual([true, true, false]);
  });

  test("marks the older ones too, but not one that arrived later or another user's", async () => {
    await fill(23);
    const { items } = await listOf(staff);
    const [latest, ...shown] = items;
    const [{ eventId }] = await prisma.notification.findMany({
      where: { userId: staff.user.id },
      orderBy: { event: { createdAt: "asc" } },
      take: 1,
    });
    await prisma.notification.create({ data: { eventId, userId: other.user.id } });

    requestHeaders.current = staff.headers;
    const response = await markRead({
      ids: shown.map(({ id }) => id),
      before: shown.at(-1)?.createdAt,
    });
    const answer = (await response.json()) as NotificationList;
    expect(answer.unread).toBe(1);
    expect(answer.items.find(({ read }) => !read)?.id).toBe(latest.id);
    expect((await listOf(other)).unread).toBe(1);
  });

  test("refuses invalid input, another origin and no session", async () => {
    requestHeaders.current = staff.headers;
    const ids = [randomUUID()];
    expect((await markRead({ ids: [] })).status).toBe(400);
    expect((await markRead({ ids: ["1"] })).status).toBe(400);
    expect((await markRead({ ids, before: "yesterday" })).status).toBe(400);
    expect((await markRead({ ids }, "https://evil.example")).status).toBe(403);
    requestHeaders.current = new Headers();
    expect((await markRead({ ids })).status).toBe(401);
    expect((await get()).status).toBe(401);
  });
});
