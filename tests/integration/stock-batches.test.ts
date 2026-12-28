import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as RESOLVE } from "@/app/api/stock-batch-lines/[id]/resolve/route";
import { POST as RETRY_LINE } from "@/app/api/stock-batch-lines/[id]/retry/route";
import { GET } from "@/app/api/stock-batches/[id]/route";
import { POST as PROCESS } from "@/app/api/stock-batches/[id]/process/route";
import { POST as RETRY_ALL } from "@/app/api/stock-batches/[id]/retry/route";
import { POST as CREATE } from "@/app/api/stock-batches/route";
import { prisma } from "@/db/client";
import { auth } from "@/lib/auth";
import { createUser } from "@/lib/create-user";
import type { ErrorBody } from "@/lib/errors";
import type { StockChange } from "@/modules/shopify/shopify-client";
import { ShopifyError } from "@/modules/shopify/shopify-error";
import { activityQuerySchema } from "@/modules/activity/activity";
import { getActivityPage } from "@/modules/activity/activity-feed";
import type * as BatchLine from "@/modules/stock-batches/batch-line";
import type { NewBatch } from "@/modules/stock-batches/new-batch";
import type { StockBatchView } from "@/modules/stock-batches/stock-batch";
import { FakeShopify } from "../support/fake-shopify";

const APP_URL = "http://localhost:3000";
const PASSWORD = "correct horse battery";
const START = 40;

const { claims, requestHeaders, shopify } = vi.hoisted(() => ({
  claims: new Set<Promise<unknown>>(),
  requestHeaders: { current: new Headers() },
  shopify: { current: null as unknown },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));
vi.mock(
  "@/modules/stock-batches/batch-line",
  async (importOriginal: () => Promise<typeof BatchLine>) => {
    const original = await importOriginal();
    return {
      ...original,
      claimLine: (batchId: string) => {
        const claim = original.claimLine(batchId);
        claims.add(claim);
        return claim.finally(() => claims.delete(claim));
      },
    };
  },
);
vi.mock("@/modules/shopify", () => ({
  getShopifyClient: () => shopify.current,
}));

class TestShopify extends FakeShopify {
  /** Runs before a write reaches the store. */
  beforeWrite: (() => Promise<void> | void) | undefined;
  failReads = false;

  override async setStock(change: StockChange) {
    await this.beforeWrite?.();
    return super.setStock(change);
  }

  override async readStock(position: Parameters<FakeShopify["readStock"]>[0]) {
    if (this.failReads) {
      throw new ShopifyError("TIMEOUT", "A planned failure.", {
        reason: "timeout",
      });
    }
    return super.readStock(position);
  }
}

interface Place {
  variantId: string;
  locationId: string;
  shopify: { inventoryItemId: string; locationId: string };
}

let fake: TestShopify;
let sessions: Record<"creator" | "colleague" | "manager", Headers>;
let nextNumber = 800_000_000_000;

async function signIn(name: string, role: "staff" | "manager") {
  const email = `batch-${name}@example.com`;
  await createUser({ email, name, role, password: PASSWORD });
  const { headers } = await auth.api.signInEmail({
    body: { email, password: PASSWORD },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

/** New variants at one new location, each with 40 in stock here and in Shopify. */
async function stock(count = 1, { tracked = true } = {}): Promise<Place[]> {
  const location = await prisma.location.create({
    data: {
      shopifyLocationId: `gid://shopify/Location/${nextNumber++}`,
      name: "Batch place",
      active: true,
    },
  });
  const variants = await prisma.variant.createManyAndReturn({
    data: Array.from({ length: count }, () => ({
      shopifyVariantId: `gid://shopify/ProductVariant/${nextNumber++}`,
      shopifyInventoryItemId: `gid://shopify/InventoryItem/${nextNumber++}`,
      shopifyProductId: `gid://shopify/Product/${nextNumber++}`,
      sku: "BATCH",
      productTitle: "Batch shirt",
      variantTitle: "M",
      tracked,
    })),
  });
  await prisma.stockLevel.createMany({
    data: variants.map(({ id }) => ({
      variantId: id,
      locationId: location.id,
      available: START,
      shopifyUpdatedAt: new Date("2026-12-01T00:00:00Z"),
      syncedAt: new Date("2026-12-01T00:00:00Z"),
    })),
  });
  return variants.map(({ id, shopifyInventoryItemId }) => {
    const position = {
      inventoryItemId: shopifyInventoryItemId,
      locationId: location.shopifyLocationId,
    };
    fake.changeInShopify(position, START);
    return { variantId: id, locationId: location.id, shopify: position };
  });
}

const input = (places: Place[], toQuantity = 50): NewBatch => ({
  clientRequestId: randomUUID(),
  note: null,
  lines: places.map(({ variantId, locationId }) => ({
    variantId,
    locationId,
    fromQuantity: START,
    toQuantity,
  })),
});

function post(body?: unknown, origin = APP_URL) {
  return new Request(`${APP_URL}/api`, {
    method: "POST",
    headers: { origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function read(response: Response | Promise<Response>) {
  const answer = await response;
  expect(answer.status).toBeLessThan(300);
  return (await answer.json()) as StockBatchView;
}
async function errorOf(response: Response | Promise<Response>) {
  const answer = await response;
  const { error } = (await answer.json()) as ErrorBody;
  return [answer.status, error.code];
}

const create = (places: Place[], toQuantity?: number) =>
  read(CREATE(post(input(places, toQuantity))));
const process = (id: string) => read(PROCESS(post(), params(id)));
const retryAll = (id: string) => read(RETRY_ALL(post(), params(id)));
const lineOf = (batch: StockBatchView) =>
  prisma.stockBatchLine.findFirstOrThrow({ where: { batchId: batch.id } });

async function numbers(place: Place) {
  const { variantId, locationId } = place;
  const level = await prisma.stockLevel.findUniqueOrThrow({
    where: { variantId_locationId: { variantId, locationId } },
  });
  const inShopify = await fake.readStock(place.shopify);
  return { local: level.available, shopify: inShopify?.available };
}

const expireClaims = (batchId: string) =>
  prisma.$executeRaw`
    UPDATE stock_batch_lines SET claimed_at = now() - interval '121 seconds'
    WHERE batch_id = ${batchId}::uuid AND status = 'sending'`;

beforeAll(async () => {
  sessions = {
    creator: await signIn("creator", "staff"),
    colleague: await signIn("colleague", "staff"),
    manager: await signIn("boss", "manager"),
  };
});

beforeEach(() => {
  fake = new TestShopify();
  shopify.current = fake;
  requestHeaders.current = sessions.creator;
});

afterAll(() => prisma.$disconnect());

describe("creating", () => {
  test("10 simultaneous saves make one batch and one change per line", async () => {
    const places = await stock(3);
    const body = input(places);
    const batches = await Promise.all(
      Array.from({ length: 10 }, () => read(CREATE(post(body)))),
    );
    expect(new Set(batches.map(({ id }) => id)).size).toBe(1);

    const [{ id }] = batches;
    await Promise.all(Array.from({ length: 10 }, () => process(id)));
    const done = await process(id);
    expect(done.status).toBe("completed");
    expect(done.lines.map(({ status }) => status)).toEqual(
      Array(3).fill("applied"),
    );
    expect(fake.appliedCount).toBe(3);
    expect(fake.writes).toHaveLength(3);
    for (const place of places) {
      expect(await numbers(place)).toEqual({ local: 50, shopify: 50 });
    }

    const events = await prisma.activityEvent.findMany({
      where: {
        entityId: { in: [id, ...places.map(({ variantId }) => variantId)] },
      },
      select: { type: true },
    });
    expect(events.map(({ type }) => type).sort()).toEqual([
      "batch_saved",
      "stock_applied",
      "stock_applied",
      "stock_applied",
    ]);
  });

  test("invalid input is refused", async () => {
    const [place] = await stock();
    const valid = input([place]);
    for (const body of [
      null,
      { ...valid, lines: [] },
      { ...valid, lines: [valid.lines[0], valid.lines[0]] },
      input([place], START),
      input([place], -1),
      input([place], 1_000_001),
      { ...valid, note: "x".repeat(201) },
      input(Array.from({ length: 201 }, () => ({ ...place, variantId: randomUUID() }))),
    ]) {
      expect(await errorOf(CREATE(post(body)))).toEqual([400, "INVALID_INPUT"]);
    }
  });

  test("untracked, deleted and unstocked variants are refused", async () => {
    const refused = [409, "LINES_NOT_SAVABLE"];
    const [good] = await stock();
    const [untracked] = await stock(1, { tracked: false });
    expect(await errorOf(CREATE(post(input([good, untracked]))))).toEqual(refused);

    const unstocked = { ...good, locationId: untracked.locationId };
    expect(await errorOf(CREATE(post(input([unstocked]))))).toEqual(refused);

    await prisma.variant.update({
      where: { id: good.variantId },
      data: { deletedAt: new Date() },
    });
    expect(await errorOf(CREATE(post(input([good]))))).toEqual(refused);
  });

  test("a request ID of another user is refused", async () => {
    const body = input(await stock());
    await read(CREATE(post(body)));
    requestHeaders.current = sessions.colleague;
    expect(await errorOf(CREATE(post(body)))).toEqual([409, "REQUEST_ID_USED"]);
  });
});

describe("access", () => {
  test("a session and the right origin are needed", async () => {
    const batch = await create(await stock());
    expect(
      await errorOf(PROCESS(post(undefined, "https://evil.example"), params(batch.id))),
    ).toEqual([403, "INVALID_ORIGIN"]);
    requestHeaders.current = new Headers();
    for (const response of [
      CREATE(post({})),
      GET(post(), params(batch.id)),
      PROCESS(post(), params(batch.id)),
      RETRY_ALL(post(), params(batch.id)),
      RETRY_LINE(post(), params(batch.id)),
    ]) {
      expect(await errorOf(response)).toEqual([401, "UNAUTHENTICATED"]);
    }
  });

  test("a colleague can look, and a manager can continue", async () => {
    const batch = await create(await stock());
    const { id: lineId } = await lineOf(batch);
    requestHeaders.current = sessions.colleague;
    expect(await read(GET(post(), params(batch.id)))).toMatchObject({
      canProcess: false,
      createdBy: "creator",
    });
    for (const response of [
      PROCESS(post(), params(batch.id)),
      RETRY_ALL(post(), params(batch.id)),
      RETRY_LINE(post(), params(lineId)),
    ]) {
      expect(await errorOf(response)).toEqual([403, "FORBIDDEN"]);
    }
    expect(fake.writes).toHaveLength(0);

    requestHeaders.current = sessions.manager;
    expect(await process(batch.id)).toMatchObject({ status: "completed" });
  });

  test("an unknown batch gives 404", async () => {
    expect(await errorOf(PROCESS(post(), params(randomUUID())))).toEqual([
      404,
      "BATCH_NOT_FOUND",
    ]);
  });
});

describe("sending", () => {
  test("one request sends 20 lines, and the next one continues", async () => {
    const batch = await create(await stock(25));
    const first = await process(batch.id);
    expect(first.status).toBe("processing");
    expect(first.lines.filter(({ status }) => status === "applied")).toHaveLength(20);
    expect((await process(batch.id)).status).toBe("completed");
    expect(fake.writes).toHaveLength(25);
  });

  test("a newer number in Shopify is a conflict and stays", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    fake.changeInShopify(place.shopify, 37);
    const done = await process(batch.id);
    expect(done).toMatchObject({
      status: "completed",
      lines: [{ status: "conflict", shopifyQuantity: 37 }],
    });
    expect(await numbers(place)).toEqual({ local: 37, shopify: 37 });
  });

  test("a stale answer never moves a newer local number back", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    await prisma.stockLevel.updateMany({
      where: { variantId: place.variantId },
      data: { available: 12, shopifyUpdatedAt: new Date(Date.now() + 60_000) },
    });
    await process(batch.id);
    expect((await numbers(place)).local).toBe(12);
  });
});

describe("retrying", () => {
  test("a refused line gets a new key", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    fake.failNextWrite({ rejected: "INVALID_LOCATION" });
    const failed = await process(batch.id);
    expect(failed.lines[0]).toMatchObject({
      status: "failed",
      problem: "This location no longer exists in Shopify.",
    });

    const queued = await read(RETRY_LINE(post(), params(failed.lines[0].id)));
    expect(queued).toMatchObject({
      status: "processing",
      lines: [{ status: "pending", problem: null }],
    });
    expect((await process(batch.id)).lines[0].status).toBe("applied");
    const [first, second] = fake.writes;
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  test("a lost answer keeps the key, so the change is made once", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    fake.failNextWrite("timeout_after_applying");
    await process(batch.id);
    // A sale after the change. The first answer still counts.
    fake.changeInShopify(place.shopify, 49);
    await retryAll(batch.id);
    expect((await process(batch.id)).lines[0].status).toBe("applied");
    expect(fake.appliedCount).toBe(1);
    expect((await numbers(place)).shopify).toBe(49);
  });

  test("a refusal after a lost answer does not allow a new key", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    fake.failNextWrite("timeout_after_applying");
    await process(batch.id);
    // Sales bring the number back to the one the user saw.
    fake.changeInShopify(place.shopify, START);
    fake.failNextWrite({ notRun: "ACCESS_DENIED" });
    await retryAll(batch.id);
    await process(batch.id);
    await retryAll(batch.id);
    await process(batch.id);

    expect(new Set(fake.writes.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
    expect(fake.appliedCount).toBe(1);
    expect((await numbers(place)).shopify).toBe(START);
  });

  test.each([
    ["the new number counts as saved", 50, "applied", 1],
    ["another number is a conflict", 45, "conflict", 1],
    ["the old number is a conflict too", START, "conflict", 1],
  ] as const)(
    "when the key is a day old, %s",
    async (_name, available, status, writes) => {
      const [place] = await stock();
      const batch = await create([place]);
      fake.failNextWrite("timeout_before_applying");
      await process(batch.id);
      await prisma.$executeRaw`
        UPDATE stock_batches SET created_at = now() - interval '1 day'
        WHERE id = ${batch.id}::uuid`;
      fake.changeInShopify(place.shopify, available);
      await retryAll(batch.id);
      expect((await process(batch.id)).lines[0].status).toBe(status);
      expect(fake.writes).toHaveLength(writes);
    },
  );

  test("a conflict whose number cannot be read can be retried", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    fake.changeInShopify(place.shopify, 37);
    fake.failReads = true;
    expect((await process(batch.id)).lines[0].status).toBe("failed");
    fake.failReads = false;
    await retryAll(batch.id);
    expect((await process(batch.id)).lines[0]).toMatchObject({
      status: "conflict",
      shopifyQuantity: 37,
    });
  });

  test("lines that did not fail are left alone", async () => {
    const batch = await create(await stock());
    await process(batch.id);
    expect(await retryAll(batch.id)).toMatchObject({
      status: "completed",
      lines: [{ status: "applied" }],
    });
  });
});

describe("a request that stops halfway", () => {
  /** Starts a request whose write waits until it is released. */
  async function stall(batchId: string) {
    const arrived = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    fake.beforeWrite = () => {
      fake.beforeWrite = undefined;
      arrived.resolve();
      return gate.promise;
    };
    const answer = process(batchId);
    await arrived.promise;
    // The other workers of this request look for a line too. A slow one could take over the line
    // after its claim has expired, before the next request does.
    await Promise.all(claims);
    return { release: gate.resolve, answer };
  }

  test("its line is taken over after 2 minutes, with the same key", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    const stalled = await stall(batch.id);

    expect(await process(batch.id)).toMatchObject({
      status: "processing",
      lines: [{ status: "sending" }],
    });
    expect(fake.writes).toHaveLength(0);

    await expireClaims(batch.id);
    expect((await process(batch.id)).lines[0].status).toBe("applied");
    stalled.release();
    await stalled.answer;

    const [first, second] = fake.writes;
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(fake.appliedCount).toBe(1);
    expect(await lineOf(batch)).toMatchObject({ status: "applied", attempts: 2 });
  });

  test("its late result does not replace the newer one", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    const stalled = await stall(batch.id);
    await expireClaims(batch.id);
    fake.changeInShopify(place.shopify, 37);
    expect((await process(batch.id)).lines[0].status).toBe("conflict");

    stalled.release();
    expect((await stalled.answer).lines[0].status).toBe("conflict");
    expect(
      await prisma.activityEvent.count({ where: { entityId: place.variantId } }),
    ).toBe(1);
  });

  test("its late result is ignored while the new request is sending", async () => {
    const [place] = await stock();
    const batch = await create([place]);
    const first = await stall(batch.id);
    await expireClaims(batch.id);
    const second = await stall(batch.id);

    first.release();
    await first.answer;
    expect(await lineOf(batch)).toMatchObject({ status: "sending", attempts: 2 });

    second.release();
    expect(await second.answer).toMatchObject({
      status: "completed",
      lines: [{ status: "applied" }],
    });
    expect(fake.appliedCount).toBe(1);
  });
});

describe("resolving a conflict", () => {
  const resolve = (lineId: string, quantity: unknown) =>
    RESOLVE(post({ quantity }), params(lineId));

  /** Shopify has 37, the user saw 40 and wants 50. */
  async function conflict() {
    const [place] = await stock();
    const batch = await create([place]);
    fake.changeInShopify(place.shopify, 37);
    const [line] = (await process(batch.id)).lines;
    expect(line.status).toBe("conflict");
    return { place, line };
  }

  const eventsOf = async ({ variantId }: Place) =>
    (
      await prisma.activityEvent.findMany({
        where: { entityId: variantId },
        orderBy: { createdAt: "asc" },
      })
    ).map(({ type }) => type);

  test.each([
    ["null", null],
    ["the same number", 37],
  ])("%s keeps Shopify's number and sends nothing", async (_name, quantity) => {
    const { place, line } = await conflict();
    const sent = fake.writes.length;
    const batch = await read(resolve(line.id, quantity));
    expect(batch.lines[0]).toMatchObject({
      status: "resolved",
      replacement: null,
    });
    expect(fake.writes).toHaveLength(sent);
    expect(await eventsOf(place)).toEqual([
      "stock_conflict",
      "conflict_resolved",
    ]);
  });

  test("another number is saved from Shopify's number, with a new key", async () => {
    const { place, line } = await conflict();
    const batch = await read(resolve(line.id, 50));
    expect(batch).toMatchObject({
      status: "completed",
      lines: [
        {
          status: "resolved",
          replacement: { toQuantity: 50, status: "applied" },
        },
      ],
    });
    const [first, second] = fake.writes;
    expect(second).toMatchObject({ changeFromQuantity: 37, quantity: 50 });
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
    expect(await numbers(place)).toEqual({ local: 50, shopify: 50 });
    expect(await eventsOf(place)).toEqual([
      "stock_conflict",
      "conflict_resolved",
      "stock_applied",
    ]);
  });

  test("a number that changed again is a new conflict", async () => {
    const { place, line } = await conflict();
    fake.changeInShopify(place.shopify, 31);
    const [resolved] = (await read(resolve(line.id, 50))).lines;
    expect(resolved.replacement?.status).toBe("conflict");
    expect(await numbers(place)).toEqual({ local: 31, shopify: 31 });
  });

  test("only one of many simultaneous choices wins", async () => {
    const { line } = await conflict();
    const answers = await Promise.all(
      [null, 50, 51, 52, 50].map((quantity) => resolve(line.id, quantity)),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([
      200, 409, 409, 409, 409,
    ]);
    expect(fake.appliedCount).toBeLessThanOrEqual(1);
    expect(
      await prisma.stockBatchLine.count({ where: { resolvesLineId: line.id } }),
    ).toBe(fake.appliedCount);
  });

  test("a line without a conflict, a bad number and other users are refused", async () => {
    const applied = await create(await stock());
    const [line] = (await process(applied.id)).lines;
    expect(await errorOf(resolve(line.id, 5))).toEqual([409, "NOT_IN_CONFLICT"]);

    const open = await conflict();
    for (const quantity of [-1, 1.5, 1_000_001, "5", undefined]) {
      expect(await errorOf(resolve(open.line.id, quantity))).toEqual([
        400,
        "INVALID_INPUT",
      ]);
    }
    requestHeaders.current = sessions.colleague;
    expect(await errorOf(resolve(open.line.id, null))).toEqual([403, "FORBIDDEN"]);
    requestHeaders.current = new Headers();
    expect(await errorOf(resolve(open.line.id, null))).toEqual([
      401,
      "UNAUTHENTICATED",
    ]);
  });

  test("the activity feed can read every event of a save and its conflict", async () => {
    const [place] = await stock();
    fake.changeInShopify(place.shopify, 41);
    const batch = await process((await create([place])).id);
    await read(RESOLVE(post({ quantity: 60 }), params(batch.lines[0].id)));

    const { entries } = await getActivityPage(activityQuerySchema.parse({}));
    const types = entries.slice(0, 6).map(({ details }) => details.type);
    expect(types.toSorted()).toEqual([
      "batch_finished_with_conflicts",
      "batch_saved",
      "batch_saved",
      "conflict_resolved",
      "stock_applied",
      "stock_conflict",
    ]);
  });

  test("a variant that was deleted since stays in conflict", async () => {
    const { place, line } = await conflict();
    await prisma.variant.update({
      where: { id: place.variantId },
      data: { deletedAt: new Date() },
    });
    expect(await errorOf(resolve(line.id, 50))).toEqual([
      409,
      "LINES_NOT_SAVABLE",
    ]);
    expect((await read(resolve(line.id, null))).lines[0].status).toBe("resolved");
  });
});
