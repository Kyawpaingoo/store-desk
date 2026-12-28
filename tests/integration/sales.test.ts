import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as SALES } from "@/app/api/cron/sales/route";
import { POST as PROCESS } from "@/app/api/sync/runs/[id]/process/route";
import { prisma } from "@/db/client";
import { AppError } from "@/lib/errors";
import type { OrderRange, ShopOrder } from "@/modules/shopify/shopify-client";
import type { DailyAnswer } from "@/modules/sync/daily-correction";
import { getLatestImport } from "@/modules/sync/import";
import { getSalesStatus } from "@/modules/sync/sales-read";
import { FakeShopify } from "../support/fake-shopify";
import { signInAs } from "../support/session";
import { createVariant } from "../support/variants";

const APP_URL = "http://localhost:3000";
const SECRET = process.env.CRON_SECRET ?? "";
const DAY_MS = 86_400_000;

const { requestHeaders, shopify } = vi.hoisted(() => ({
  requestHeaders: { current: new Headers() },
  shopify: { current: null as unknown },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));
vi.mock("@/modules/shopify", () => ({
  getShopifyClient: () => {
    if (!shopify.current) throw new AppError(503, "SHOPIFY_NOT_CONNECTED", "");
    return shopify.current;
  },
}));

class TestShopify extends FakeShopify {
  /** Runs after the orders were read and before the job gets them. */
  afterRead: (() => Promise<void> | void) | undefined;

  override async readOrders(range: OrderRange) {
    const orders = await super.readOrders(range);
    await this.afterRead?.();
    return orders;
  }
}

let fake: TestShopify;
let manager: Awaited<ReturnType<typeof signInAs>>;
let tee: { id: string; shopifyVariantId: string };
let cap: typeof tee;

/** Noon in the store, some days ago. */
function daysAgo(days: number) {
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  return new Date(Date.parse(`${today}T12:00:00+07:00`) - days * DAY_MS);
}

const dateOf = (time: Date) => time.toISOString().slice(0, 10);

function order(
  days: number,
  lines: [{ shopifyVariantId: string } | null, number][],
  cancelled = false,
): ShopOrder {
  return {
    createdAt: daysAgo(days),
    cancelled,
    lines: lines.map(([variant, units]) => ({
      variantId: variant?.shopifyVariantId ?? null,
      units,
    })),
  };
}

const call = (authorization = `Bearer ${SECRET}`) =>
  SALES(
    new Request(`${APP_URL}/api/cron/sales`, {
      method: "POST",
      headers: { authorization },
    }),
  );

async function run() {
  const response = await call();
  expect(response.status).toBe(200);
  return (await response.json()) as DailyAnswer;
}

async function runToEnd() {
  const answer = await run();
  expect(answer).toMatchObject({ nextRequestInSeconds: null, problems: [] });
  return answer.runId;
}

async function sales() {
  const rows = await prisma.dailySale.findMany({
    orderBy: [{ salesDate: "asc" }, { units: "asc" }],
  });
  return rows.map(({ variantId, salesDate, units }) => [
    variantId === tee.id ? "tee" : "cap",
    dateOf(salesDate),
    units,
  ]);
}

const findRun = (id: string) => prisma.syncRun.findUniqueOrThrow({ where: { id } });

async function loseHeartbeat(id: string) {
  await prisma.$executeRaw`
    UPDATE sync_runs SET heartbeat_at = now() - interval '61 seconds'
    WHERE id = ${id}::uuid`;
}

/** A request that reads the orders and then stops until it is released. */
async function stallWorker() {
  const arrived = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  fake.afterRead = () => {
    fake.afterRead = undefined;
    arrived.resolve();
    return gate.promise;
  };
  const answer = run();
  await arrived.promise;
  const { id } = await prisma.syncRun.findFirstOrThrow({
    where: { type: "sales", status: "running" },
  });
  return { id, release: gate.resolve, fail: gate.reject, answer };
}

function silence(level: "warn" | "error") {
  return vi.spyOn(console, level).mockImplementation(() => undefined);
}

beforeAll(async () => {
  manager = await signInAs("manager", "Sales manager");
  tee = await createVariant();
  cap = await createVariant();
});
beforeEach(async () => {
  requestHeaders.current = manager.headers;
  fake = new TestShopify();
  shopify.current = fake;
  await prisma.dailySale.deleteMany();
  await prisma.syncRun.deleteMany();
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await prisma.syncRun.deleteMany();
  await prisma.$disconnect();
});

test.each([
  ["no secret", ""],
  ["a wrong secret", "Bearer wrong"],
])("%s is refused, also with a manager's session", async (_name, authorization) => {
  expect((await call(authorization)).status).toBe(401);
  expect(await prisma.syncRun.count()).toBe(0);
});

test("no run is created while Shopify is not set up", async () => {
  shopify.current = null;
  expect((await call()).status).toBe(503);
  expect(await prisma.syncRun.count()).toBe(0);
});

describe("the totals", () => {
  test("cover 28 complete days, and a second run gives the same", async () => {
    fake.setOrders(
      order(0, [[tee, 100]]),
      order(1, [[tee, 2], [cap, 5]]),
      order(1, [[tee, 1], [null, 9]]),
      order(28, [[tee, 4]]),
      order(29, [[tee, 100]]),
      order(3, [[tee, 100]], true),
    );
    const runId = await runToEnd();

    const expected = [
      ["tee", dateOf(daysAgo(28)), 4],
      ["tee", dateOf(daysAgo(1)), 3],
      ["cap", dateOf(daysAgo(1)), 5],
    ];
    expect(await sales()).toEqual(expected);
    expect(await findRun(runId)).toMatchObject({
      type: "sales",
      status: "succeeded",
      startedById: null,
      claimId: null,
      error: null,
      rowsRead: 4,
      rowsChanged: 3,
    });

    expect(await runToEnd()).not.toBe(runId);
    expect(await sales()).toEqual(expected);
  });

  test("follow a refund and a cancellation on the next run", async () => {
    fake.setOrders(order(2, [[tee, 5]]), order(3, [[tee, 7]]));
    await runToEnd();
    fake.setOrders(order(2, [[tee, 1]]), order(3, [[tee, 7]], true));
    await runToEnd();
    expect(await sales()).toEqual([["tee", dateOf(daysAgo(2)), 1]]);

    fake.setOrders();
    await runToEnd();
    expect(await sales()).toEqual([]);
  });

  test("leave out unknown variants and log how many there are", async () => {
    const warn = silence("warn");
    const unknown = (number: number) => ({
      shopifyVariantId: `gid://shopify/ProductVariant/${2 ** 48 + number}`,
    });
    fake.setOrders(
      order(1, [[tee, 1], [unknown(1), 3]]),
      order(2, [[unknown(1), 3], [unknown(2), 3]]),
    );
    await runToEnd();
    expect(await sales()).toEqual([["tee", dateOf(daysAgo(1)), 1]]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toMatchObject({ unknownVariants: 2 });
  });
});

describe("a failure", () => {
  beforeEach(async () => {
    silence("error");
    fake.setOrders(order(1, [[tee, 3]]));
    await runToEnd();
  });

  test.each([
    ["ORDERS_SCOPE_MISSING", "read_orders"],
    ["ORDERS_NOT_APPROVED", "protected customer data"],
    ["timeout", "did not answer"],
  ] as const)("%s keeps the old rows and is stored on the run", async (fault, text) => {
    fake.setOrders(order(1, [[tee, 50]]));
    fake.failNextOrderRead(fault);

    const { runId, nextRequestInSeconds, problems } = await run();

    expect(nextRequestInSeconds).toBeNull();
    expect(problems).toEqual([expect.stringContaining(text)]);
    expect(await sales()).toEqual([["tee", dateOf(daysAgo(1)), 3]]);
    expect(await findRun(runId)).toMatchObject({
      status: "failed",
      error: problems[0],
      claimId: null,
    });

    await runToEnd();
    expect(await sales()).toEqual([["tee", dateOf(daysAgo(1)), 50]]);
  });

  test("while saving also keeps the old rows", async () => {
    fake.setOrders(order(1, [[tee, 2 ** 31]]));
    const { problems } = await run();
    expect(problems).toEqual([expect.stringContaining("Something went wrong")]);
    expect(await sales()).toEqual([["tee", dateOf(daysAgo(1)), 3]]);
  });
});

describe("two requests", () => {
  test("a second one waits while the first works", async () => {
    fake.setOrders(order(1, [[tee, 3]]));
    const first = await stallWorker();

    expect(await run()).toEqual({ runId: first.id, nextRequestInSeconds: 15, problems: [] });
    expect(await prisma.syncRun.count()).toBe(1);

    first.release();
    expect(await first.answer).toMatchObject({ runId: first.id, nextRequestInSeconds: null });
    expect(await sales()).toEqual([["tee", dateOf(daysAgo(1)), 3]]);
  });

  test("a run whose request died is taken over, and the late request writes nothing", async () => {
    fake.setOrders(order(1, [[tee, 3]]));
    const late = await stallWorker();
    await loseHeartbeat(late.id);
    fake.setOrders(order(1, [[tee, 4]]));

    expect(await runToEnd()).toBe(late.id);
    const saved = await findRun(late.id);

    late.release();
    expect(await late.answer).toMatchObject({ nextRequestInSeconds: 15, problems: [] });
    expect(await sales()).toEqual([["tee", dateOf(daysAgo(1)), 4]]);
    expect(await findRun(late.id)).toEqual(saved);
  });

  test("a late request cannot fail a run that was taken over", async () => {
    silence("error");
    const late = await stallWorker();
    await loseHeartbeat(late.id);
    const { claimId } = await prisma.syncRun.update({
      where: { id: late.id },
      data: { claimId: randomUUID() },
    });
    late.fail(new Error("Too late"));
    expect(await late.answer).toMatchObject({ nextRequestInSeconds: 15 });
    expect(await findRun(late.id)).toMatchObject({ status: "running", claimId });
  });
});

describe("the status for the reorder page", () => {
  test("is empty before the first run", async () => {
    expect(await getSalesStatus()).toEqual({ lastSuccess: null, lastFailure: null });
  });

  test("keeps the last success and shows only a newer failure", async () => {
    silence("error");
    const success = {
      finishedAt: expect.any(String),
      firstDay: dateOf(daysAgo(28)),
      lastDay: dateOf(daysAgo(1)),
    };
    await runToEnd();
    expect(await getSalesStatus()).toEqual({ lastSuccess: success, lastFailure: null });

    fake.failNextOrderRead("ORDERS_SCOPE_MISSING");
    const { problems } = await run();
    expect(await getSalesStatus()).toEqual({
      lastSuccess: success,
      lastFailure: { finishedAt: expect.any(String), message: problems[0] },
    });

    await runToEnd();
    expect((await getSalesStatus()).lastFailure).toBeNull();
  });
});

test("a sales run never shows up as an import", async () => {
  const runId = await runToEnd();
  expect(await getLatestImport(manager.user)).toBeNull();
  const answer = await PROCESS(
    new Request(APP_URL, { method: "POST", headers: { origin: APP_URL } }),
    { params: Promise.resolve({ id: runId }) },
  );
  expect(answer.status).toBe(404);
});
