import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { GET, POST } from "@/app/api/sync/import/route";
import { POST as RECONCILE } from "@/app/api/cron/reconcile/route";
import { POST as PROCESS } from "@/app/api/sync/runs/[id]/process/route";
import { prisma } from "@/db/client";
import { PrismaClient } from "@/db/generated/client";
import { auth } from "@/lib/auth";
import { createUser } from "@/lib/create-user";
import { AppError } from "@/lib/errors";
import { activityQuerySchema } from "@/modules/activity/activity";
import { getActivityPage } from "@/modules/activity/activity-feed";
import type { ShopifyClient } from "@/modules/shopify/shopify-client";
import { ShopifyError } from "@/modules/shopify/shopify-error";
import {
  getLatestImport,
  processImport,
  startImport,
} from "@/modules/sync/import";
import type { DailyAnswer } from "@/modules/sync/daily-correction";
import type { ProcessAnswer, SyncAnswer } from "@/modules/sync/sync-progress";
import { FakeShopify } from "../support/fake-shopify";

const APP_URL = "http://localhost:3000";
const PASSWORD = "correct horse battery";
const MAIN = "gid://shopify/Location/1";
const SHOP = "gid://shopify/Location/2";
const LOCATIONS = [
  { id: MAIN, name: "Main warehouse", active: true },
  { id: SHOP, name: "Shop", active: true },
];
const LONG_AGO = new Date("2026-01-01T00:00:00Z");

// An import covers the whole catalogue, so it needs a database of its own. An ordinary role owns
// it, as on Neon, because VACUUM needs the owner of a table.
const { adminUrl, requestHeaders, shopify } = vi.hoisted(() => {
  const adminUrl = process.env.DATABASE_URL ?? "";
  const url = new URL(adminUrl);
  url.pathname = "/import_test";
  url.username = "import_owner";
  url.password = "import_owner";
  process.env.DATABASE_URL = url.toString();
  process.env.DIRECT_URL = url.toString();
  return {
    adminUrl,
    requestHeaders: { current: new Headers() },
    shopify: { current: null as ShopifyClient | null },
  };
});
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
  chunkReads = 0;
  /** Runs after a chunk was read and before the import gets it. */
  afterRead: (() => Promise<void> | void) | undefined;

  override async readImportChunk(operationId: string, position: number) {
    this.chunkReads += 1;
    const chunk = await super.readImportChunk(operationId, position);
    await this.afterRead?.();
    return chunk;
  }
}

let manager: { id: string; role: "manager" };
let staff: { id: string; role: "staff" };
let managerHeaders: Headers;
let staffHeaders: Headers;

function connect({ variants = 3, chunkRows = 500 } = {}) {
  const fake = new TestShopify([], () => new Date(), chunkRows);
  fake.addLocations(...LOCATIONS);
  fake.fillCatalog(variants);
  shopify.current = fake;
  return fake;
}

const variantId = (number: number) => `gid://shopify/ProductVariant/${number}`;
const itemId = (number: number) => `gid://shopify/InventoryItem/${number}`;

async function start() {
  const { run } = await startImport(manager);
  return run.id;
}

async function finish(runId: string) {
  for (let requests = 1; requests <= 100; requests += 1) {
    const { run } = await processImport(manager, runId);
    if (run.status !== "running") return run;
  }
  throw new Error("The import did not finish.");
}

const runImport = async () => finish(await start());
const step = (runId: string) => processImport(manager, runId, 0);

/** Moves a run to where the first chunk is next. */
async function startReading() {
  const runId = await start();
  await step(runId);
  expect((await step(runId)).run.phase).toBe("saving");
  return runId;
}

async function loseHeartbeat(runId: string) {
  await prisma.$executeRaw`
    UPDATE sync_runs SET heartbeat_at = now() - interval '61 seconds'
    WHERE id = ${runId}::uuid`;
}

/** A request that reads a chunk and then stops until it is released. */
async function stallWorker(fake: TestShopify, runId: string) {
  const arrived = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  fake.afterRead = () => {
    fake.afterRead = undefined;
    arrived.resolve();
    return gate.promise;
  };
  const answer = step(runId);
  await arrived.promise;
  return { release: gate.resolve, answer };
}

/** Everything an import writes, without the times. */
async function contents() {
  const [variants, locations, levels] = await Promise.all([
    prisma.variant.findMany({
      orderBy: { shopifyVariantId: "asc" },
      omit: { syncedAt: true },
    }),
    prisma.location.findMany({
      orderBy: { shopifyLocationId: "asc" },
      omit: { syncedAt: true },
    }),
    prisma.stockLevel.findMany({
      orderBy: [{ variantId: "asc" }, { locationId: "asc" }],
      select: { variantId: true, locationId: true, available: true },
    }),
  ]);
  return { variants, locations, levels };
}

async function available(number: number, location: string) {
  const level = await prisma.stockLevel.findFirst({
    where: {
      variant: { shopifyVariantId: variantId(number) },
      location: { shopifyLocationId: location },
    },
    select: { available: true },
  });
  return level?.available ?? null;
}

function findVariant(number: number) {
  return prisma.variant.findUniqueOrThrow({
    where: { shopifyVariantId: variantId(number) },
  });
}

function eventsOf(runId: string) {
  return prisma.activityEvent.findMany({ where: { entityId: runId } });
}

function silence(level: "warn" | "error") {
  return vi.spyOn(console, level).mockImplementation(() => undefined);
}

async function signIn(role: "staff" | "manager") {
  const email = `import-${role}@example.com`;
  await createUser({ email, name: `Import ${role}`, role, password: PASSWORD });
  const { headers, response } = await auth.api.signInEmail({
    body: { email, password: PASSWORD },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { id: response.user.id, headers: new Headers({ cookie }) };
}

beforeAll(async () => {
  const admin = new PrismaClient({
    adapter: new PrismaPg({ connectionString: adminUrl }),
  });
  await admin.$executeRaw`CREATE ROLE import_owner LOGIN PASSWORD 'import_owner'`;
  await admin.$executeRaw`CREATE DATABASE import_test OWNER import_owner`;
  await admin.$disconnect();
  const cli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  execFileSync("node", [cli, "migrate", "deploy"], { stdio: "pipe" });

  const managerSession = await signIn("manager");
  const staffSession = await signIn("staff");
  manager = { id: managerSession.id, role: "manager" };
  staff = { id: staffSession.id, role: "staff" };
  managerHeaders = managerSession.headers;
  staffHeaders = staffSession.headers;
}, 60_000);

beforeEach(async () => {
  requestHeaders.current = managerHeaders;
  shopify.current = null;
  await prisma.stockBatch.deleteMany();
  await prisma.stockLevel.deleteMany();
  await prisma.variant.deleteMany();
  await prisma.location.deleteMany();
  await prisma.syncRun.deleteMany();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

afterAll(() => prisma.$disconnect());

describe("a complete import", () => {
  test("saves locations, variants and stock, and records one event", async () => {
    const fake = connect();
    fake.addLocations({
      id: "gid://shopify/Location/3",
      name: "Closed",
      active: false,
    });
    fake.addVariants(
      {
        variantId: variantId(4),
        inventoryItemId: itemId(4),
        productId: "gid://shopify/Product/9",
        sku: "",
        productTitle: 'Tee "日本"\nCafé',
        variantTitle: "Default Title",
        tracked: false,
      },
      {
        variantId: variantId(5),
        inventoryItemId: itemId(5),
        productId: "gid://shopify/Product/9",
        sku: "SKU-1",
        productTitle: "Same SKU as another",
        variantTitle: "M",
        tracked: true,
      },
    );
    fake.changeInShopify({ inventoryItemId: itemId(5), locationId: MAIN }, -3);

    const run = await runImport();

    // 3 locations, 5 variants and 7 stock levels. Shopify counts no locations.
    expect(run).toMatchObject({
      type: "import",
      status: "succeeded",
      phase: null,
      startedBy: "Import manager",
      rowsRead: 12,
      rowCount: 12,
      rowsChanged: 15,
      message: null,
    });
    const { variants, locations, levels } = await contents();
    expect(variants).toHaveLength(5);
    expect(levels).toHaveLength(7);
    expect(locations.map(({ name, active }) => [name, active])).toEqual([
      ["Main warehouse", true],
      ["Shop", true],
      ["Closed", false],
    ]);
    expect(await findVariant(4)).toMatchObject({
      sku: "",
      productTitle: 'Tee "日本"\nCafé',
      tracked: false,
      deletedAt: null,
    });
    expect((await findVariant(5)).sku).toBe((await findVariant(1)).sku);
    expect(await available(2, MAIN)).toBe(2);
    expect(await available(2, SHOP)).toBe(3);
    expect(await available(4, MAIN)).toBeNull();
    expect(await available(5, MAIN)).toBe(-3);

    expect(await eventsOf(run.id)).toMatchObject([
      {
        type: "import_completed",
        actorType: "user",
        actorId: manager.id,
        entityType: "sync_run",
        data: { rowsRead: 12, rowsChanged: 15 },
      },
    ]);
  });

  test("a second import of the same data changes nothing", async () => {
    connect();
    await runImport();
    const before = await contents();

    const second = await runImport();

    expect(second).toMatchObject({ status: "succeeded", rowsChanged: 0 });
    expect(await contents()).toEqual(before);
  });

  test("only real changes are counted", async () => {
    const fake = connect();
    await runImport();
    fake.changeInShopify({ inventoryItemId: itemId(1), locationId: MAIN }, 90);
    fake.addVariants({
      variantId: variantId(2),
      inventoryItemId: itemId(2),
      productId: "gid://shopify/Product/1",
      sku: "RENAMED",
      productTitle: "Café tee 1",
      variantTitle: "Size 2",
      tracked: true,
    });

    expect((await runImport()).rowsChanged).toBe(2);
    expect(await available(1, MAIN)).toBe(90);
    expect((await findVariant(2)).sku).toBe("RENAMED");
  });

  test("a stock time is never older than the snapshot", async () => {
    const fake = connect({ variants: 1 });
    const position = { inventoryItemId: itemId(1), locationId: MAIN };
    fake.changeInShopify(position, 7, LONG_AGO);

    const { id } = await runImport();

    const run = await prisma.syncRun.findUniqueOrThrow({ where: { id } });
    const level = await prisma.stockLevel.findFirstOrThrow({
      where: { available: 7 },
    });
    expect(level.shopifyUpdatedAt).toEqual(run.snapshotAt);
  });

  test("an empty store finishes", async () => {
    connect({ variants: 0 });
    expect(await runImport()).toMatchObject({
      status: "succeeded",
      rowsRead: 0,
      rowCount: 0,
    });
  });

  test("an ordinary table owner can vacuum", async () => {
    connect();
    const [role] = await prisma.$queryRaw<{ superuser: boolean }[]>`
      SELECT rolsuper AS superuser FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ superuser: false });
    const vacuums = () => prisma.$queryRaw<{ name: string; count: number }[]>`
      SELECT relname::text AS name, vacuum_count::int AS count
      FROM pg_stat_user_tables
      WHERE relname IN ('variants', 'locations', 'stock_levels')
      ORDER BY relname`;
    const before = await vacuums();

    await runImport();

    await vi.waitFor(async () => {
      expect(await vacuums()).toEqual(
        before.map(({ name, count }) => ({ name, count: count + 1 })),
      );
    });
  });

  test("a failed vacuum does not fail the import", async () => {
    connect();
    const warn = silence("warn");

    const run = await prisma.$transaction(
      async (tx) => {
        // A vacuum waits for this lock, but ordinary reads and writes do not.
        await tx.$executeRaw`LOCK TABLE variants IN SHARE UPDATE EXCLUSIVE MODE`;
        const importing = runImport();
        await vi.waitFor(
          async () => {
            const cancelled = await prisma.$queryRaw<unknown[]>`
              SELECT pg_cancel_backend(pid) FROM pg_stat_activity
              WHERE query LIKE 'VACUUM%' AND wait_event_type = 'Lock'`;
            expect(cancelled).toHaveLength(1);
          },
          { timeout: 10_000 },
        );
        return importing;
      },
      { timeout: 20_000 },
    );

    expect(run).toMatchObject({ status: "succeeded" });
    expect(String(warn.mock.lastCall?.[0])).toContain("vacuum");
  });
});

describe("one request at a time", () => {
  test("ten starts at once give one run", async () => {
    connect();

    const starts = await Promise.all(
      Array.from({ length: 10 }, () => startImport(manager)),
    );

    expect(new Set(starts.map(({ run }) => run.id)).size).toBe(1);
    expect(starts.filter(({ created }) => created)).toHaveLength(1);
    expect(await prisma.syncRun.count()).toBe(1);
  });

  test("simultaneous requests start one export and read each chunk once", async () => {
    const fake = connect({ chunkRows: 2 });
    const runId = await start();

    const answers = await Promise.all(
      Array.from({ length: 5 }, () => processImport(manager, runId)),
    );

    expect(await finish(runId)).toMatchObject({
      status: "succeeded",
      rowsRead: 9,
      rowsChanged: 11,
    });
    expect(fake.startedImports).toBe(1);
    expect(fake.chunkReads).toBe(5);
    expect(
      answers.every(
        ({ run, nextRequestInSeconds }) =>
          (nextRequestInSeconds === null) === (run.status !== "running"),
      ),
    ).toBe(true);
  });

  test("a second request does no work while the first is busy", async () => {
    const fake = connect({ chunkRows: 2 });
    const runId = await startReading();
    const worker = await stallWorker(fake, runId);

    const second = await step(runId);

    expect(second).toMatchObject({
      nextRequestInSeconds: 5,
      run: { status: "running", rowsRead: 0 },
    });
    expect(fake.chunkReads).toBe(1);
    worker.release();
    expect((await worker.answer).run.rowsRead).toBe(2);
  });

  test("a slow call to Shopify keeps its claim", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const fake = connect();
    const runId = await startReading();
    const worker = await stallWorker(fake, runId);
    await loseHeartbeat(runId);

    vi.advanceTimersByTime(15_000);
    const deadline = Date.now() + 5000;
    let fresh = 0;
    while (fresh === 0 && Date.now() < deadline) {
      [{ fresh }] = await prisma.$queryRaw<[{ fresh: number }]>`
        SELECT count(*)::int AS fresh FROM sync_runs
        WHERE heartbeat_at > now() - interval '30 seconds'`;
    }

    expect(fresh).toBe(1);
    expect((await step(runId)).nextRequestInSeconds).toBe(5);
    expect(fake.chunkReads).toBe(1);
    worker.release();
    expect((await worker.answer).run.status).toBe("succeeded");
  });

  test("a late worker cannot save after a takeover", async () => {
    const fake = connect({ chunkRows: 2 });
    const runId = await startReading();
    const late = await stallWorker(fake, runId);
    await loseHeartbeat(runId);
    const current = await stallWorker(fake, runId);

    late.release();
    expect(await late.answer).toMatchObject({
      nextRequestInSeconds: 5,
      run: { rowsRead: 0 },
    });
    expect(await prisma.variant.count()).toBe(0);

    current.release();
    expect((await current.answer).run.rowsRead).toBe(2);
    expect((await finish(runId)).rowsChanged).toBe(11);
  });

  test("a late worker changes nothing after the run ended", async () => {
    const fake = connect();
    const runId = await startReading();
    const late = await stallWorker(fake, runId);
    await loseHeartbeat(runId);
    const ended = await finish(runId);
    const before = await contents();

    late.release();

    expect(await late.answer).toEqual({ run: ended, nextRequestInSeconds: null });
    expect(await contents()).toEqual(before);
    expect(await eventsOf(runId)).toHaveLength(1);
  });
});

describe("continuing", () => {
  test("a crash in every chunk leads to the same result", async () => {
    const fake = connect({ chunkRows: 2 });
    const runId = await startReading();

    let crashes = 0;
    let status = "running";
    while (status === "running") {
      await stallWorker(fake, runId);
      crashes += 1;
      await loseHeartbeat(runId);
      ({ status } = (await step(runId)).run);
    }

    expect(crashes).toBe(5);
    expect(fake.startedImports).toBe(1);
    expect(await getLatestImport(manager)).toMatchObject({
      status: "succeeded",
      rowsRead: 9,
      rowsChanged: 11,
    });
    const { variants, levels } = await contents();
    expect([variants.length, levels.length]).toEqual([3, 6]);
  });

  test("a start with an unknown result finds the same export", async () => {
    const fake = connect();
    silence("warn");
    fake.failNextStart("timeout_after_starting");
    const runId = await start();

    expect(await processImport(manager, runId)).toMatchObject({
      nextRequestInSeconds: 15,
      run: {
        phase: "starting",
        message: expect.stringContaining("not answering"),
      },
    });
    expect(await finish(runId)).toMatchObject({
      status: "succeeded",
      message: null,
    });
    expect(fake.startedImports).toBe(1);
  });

  test("a busy Shopify is asked again later", async () => {
    const fake = connect();
    fake.failNextStart("busy");
    const runId = await start();

    expect(await processImport(manager, runId)).toMatchObject({
      nextRequestInSeconds: 30,
      run: { status: "running", message: expect.stringContaining("busy") },
    });
    expect((await finish(runId)).status).toBe("succeeded");
  });

  test("rows written after an export with a lost answer are kept", async () => {
    const fake = connect();
    await runImport();
    const realStart = fake.startImport.bind(fake);
    vi.spyOn(fake, "startImport")
      .mockImplementationOnce(async (id) => {
        await realStart(id);
        return { status: "unknown", reason: "timeout" };
      })
      .mockResolvedValueOnce({ status: "busy" });
    silence("warn");
    const runId = await start();
    await processImport(manager, runId);
    await processImport(manager, runId);

    await prisma.$executeRaw`
      UPDATE stock_levels s SET available = 77, synced_at = now()
      FROM variants v, locations l
      WHERE v.id = s.variant_id AND v.shopify_variant_id = ${variantId(1)}
        AND l.id = s.location_id AND l.shopify_location_id = ${MAIN}`;
    await prisma.$executeRaw`
      INSERT INTO variants (shopify_variant_id, shopify_inventory_item_id,
        shopify_product_id, sku, product_title, variant_title, tracked, synced_at)
      VALUES (${variantId(50)}, ${itemId(50)}, 'gid://shopify/Product/50',
        '', 'New', 'M', true, now())`;

    expect((await finish(runId)).status).toBe("succeeded");
    expect(await available(1, MAIN)).toBe(77);
    const added = await prisma.variant.findUniqueOrThrow({
      where: { shopifyVariantId: variantId(50) },
    });
    expect(added.deletedAt).toBeNull();
  });

  test("the run waits while Shopify prepares the file", async () => {
    const fake = connect();
    fake.planNextImport({ runningReads: 1 });
    const runId = await start();

    expect(await processImport(manager, runId)).toMatchObject({
      nextRequestInSeconds: 3,
      run: { phase: "waiting_for_shopify", rowCount: null, message: null },
    });
    expect((await finish(runId)).status).toBe("succeeded");
  });

  test("a temporary error keeps the position", async () => {
    const fake = connect({ chunkRows: 2 });
    const warn = silence("warn");
    const runId = await startReading();
    await step(runId);
    fake.failNextChunk("timeout");

    expect(await processImport(manager, runId)).toMatchObject({
      nextRequestInSeconds: 15,
      run: {
        status: "running",
        rowsRead: 2,
        message: expect.stringContaining("not answering"),
      },
    });
    expect(warn).toHaveBeenCalledOnce();
    expect(await finish(runId)).toMatchObject({
      status: "succeeded",
      rowsChanged: 11,
      message: null,
    });
  });

  test("an unexpected error frees the run for the next request", async () => {
    const fake = connect();
    const runId = await startReading();
    fake.afterRead = () => {
      fake.afterRead = undefined;
      throw new TypeError("A bug");
    };

    await expect(step(runId)).rejects.toThrow("A bug");
    expect((await finish(runId)).status).toBe("succeeded");
  });
});

describe("an error that never goes away", () => {
  async function failUntilItEnds(runId: string) {
    silence("warn");
    silence("error");
    for (let requests = 1; requests < 5; requests += 1) {
      await expect(processImport(manager, runId)).rejects.toThrow("bug");
    }
    expect(await processImport(manager, runId)).toMatchObject({
      nextRequestInSeconds: null,
      run: {
        status: "failed",
        message: expect.stringContaining("several times"),
      },
    });
    expect((await startImport(manager)).created).toBe(true);
  }

  test("ends the run when Shopify cannot be asked", async () => {
    const fake = connect();
    vi.spyOn(fake, "startImport").mockRejectedValue(new TypeError("bug"));
    await failUntilItEnds(await start());
  });

  test("ends the run when a chunk cannot be read", async () => {
    const fake = connect();
    const runId = await startReading();
    vi.spyOn(fake, "readImportChunk").mockRejectedValue(new TypeError("bug"));
    await failUntilItEnds(runId);
  });

  test("ends the run when it cannot be finished", async () => {
    connect();
    const runId = await startReading();
    await prisma.$executeRaw`
      CREATE FUNCTION refuse_end() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN RAISE EXCEPTION ''bug''; END'`;
    await prisma.$executeRaw`
      CREATE TRIGGER refuse_end BEFORE UPDATE ON sync_runs FOR EACH ROW
      WHEN (NEW.status = 'succeeded') EXECUTE FUNCTION refuse_end()`;
    try {
      await failUntilItEnds(runId);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER refuse_end ON sync_runs`;
      await prisma.$executeRaw`DROP FUNCTION refuse_end()`;
    }
  });
});

describe("a failed import", () => {
  beforeEach(() => {
    silence("error");
  });

  test.each([
    ["failed", { end: { failed: "INTERNAL_SERVER_ERROR" } }, "could not finish"],
    ["cancelled", { end: "cancelled" }, "was cancelled"],
    ["expired", { end: "expired" }, "no longer has the file"],
  ] as const)("%s in Shopify", async (_name, plan, message) => {
    const fake = connect();
    await runImport();
    const before = await contents();
    fake.planNextImport(plan);

    const run = await runImport();

    expect(run).toMatchObject({
      status: "failed",
      message: expect.stringContaining(message),
    });
    expect(run.message).not.toContain("INTERNAL_SERVER_ERROR");
    expect(await contents()).toEqual(before);
    expect(await eventsOf(run.id)).toMatchObject([
      { type: "import_failed", actorId: manager.id },
    ]);
    expect((await runImport()).status).toBe("succeeded");
  });

  test("access refused at the start shows what to do", async () => {
    connect().failNextStart("access_denied");
    const runId = await start();

    expect(await processImport(manager, runId)).toMatchObject({
      nextRequestInSeconds: null,
      run: {
        status: "failed",
        message: expect.stringContaining("Enable bulk queries"),
      },
    });
  });

  test("access lost halfway removes nothing and hides Shopify's text", async () => {
    const fake = connect();
    await runImport();
    connect({ variants: 1 }).afterRead = () => {
      throw new ShopifyError("UNAUTHORIZED", "internal details");
    };

    const run = await runImport();

    expect(run.message).toContain("Shopify refused access");
    expect(run.message).not.toContain("internal details");
    expect(fake.startedImports).toBe(1);
    expect(await prisma.variant.count({ where: { deletedAt: null } })).toBe(3);
    expect(await prisma.stockLevel.count()).toBe(6);
  });

  test("a stock level without its variant fails and undoes its chunk", async () => {
    const fake = connect({ variants: 1 });
    const read = fake.readImportChunk.bind(fake);
    fake.readImportChunk = async (...args) => {
      const chunk = await read(...args);
      return chunk.status === "read" ? { ...chunk, variants: [] } : chunk;
    };

    expect(await runImport()).toMatchObject({
      status: "failed",
      rowsRead: 0,
      message: expect.stringContaining("does not list"),
    });
    expect(await prisma.stockLevel.count()).toBe(0);
  });

  test("a stock level at an unknown location fails", async () => {
    const fake = connect({ variants: 1 });
    fake.listLocations = async () => [LOCATIONS[0]];

    expect(await runImport()).toMatchObject({
      status: "failed",
      message: expect.stringContaining("does not list"),
    });
  });

  test("a file with fewer rows than Shopify counted removes nothing", async () => {
    connect();
    await runImport();
    const fake = connect({ variants: 1 });
    const readStatus = fake.readImportStatus.bind(fake);
    fake.readImportStatus = async (operationId) => {
      const file = await readStatus(operationId);
      return file.status === "completed" ? { ...file, rowCount: 9 } : file;
    };

    expect(await runImport()).toMatchObject({
      status: "failed",
      message: expect.stringContaining("incomplete"),
    });
    expect(await prisma.variant.count({ where: { deletedAt: null } })).toBe(3);
  });

  test("a value the database refuses ends the run", async () => {
    const fake = connect({ variants: 1 });
    fake.changeInShopify(
      { inventoryItemId: itemId(1), locationId: MAIN },
      3_000_000_000,
    );

    expect(await runImport()).toMatchObject({
      status: "failed",
      message: expect.stringContaining("could not be saved"),
    });
    expect(await prisma.variant.count()).toBe(0);
  });
});

describe("rows that differ from the file", () => {
  test("stock written after the snapshot is kept, even with an old time", async () => {
    connect({ variants: 2 });
    await runImport();
    const runId = await startReading();
    const { id } = await findVariant(1);
    await prisma.$executeRaw`
      UPDATE stock_levels
      SET available = 77, shopify_updated_at = ${LONG_AGO}, synced_at = now()
      WHERE variant_id = ${id}::uuid`;

    expect(await finish(runId)).toMatchObject({ rowsChanged: 0 });
    expect(await available(1, MAIN)).toBe(77);
    expect(await available(1, SHOP)).toBe(77);
    expect(await available(2, MAIN)).toBe(2);
  });

  test("a variant written after the snapshot is neither changed nor deleted", async () => {
    connect({ variants: 2 });
    await runImport();
    const runId = await startReading();
    await prisma.$executeRaw`
      UPDATE variants SET product_title = 'Newer title', synced_at = now()
      WHERE shopify_variant_id = ${variantId(1)}`;
    await prisma.$executeRaw`
      INSERT INTO variants (
        shopify_variant_id, shopify_inventory_item_id, shopify_product_id,
        sku, product_title, variant_title, tracked, synced_at
      ) VALUES (
        ${variantId(50)}, ${itemId(50)}, 'gid://shopify/Product/50',
        '', 'Created later', 'M', true, now()
      )`;

    expect(await finish(runId)).toMatchObject({
      status: "succeeded",
      rowsChanged: 0,
    });
    expect((await findVariant(1)).productTitle).toBe("Newer title");
    expect((await findVariant(50)).deletedAt).toBeNull();
  });

  test("missing variants, stock and locations are retired, then restored", async () => {
    connect();
    await runImport();
    const { id } = await findVariant(3);
    const location = await prisma.location.findUniqueOrThrow({
      where: { shopifyLocationId: SHOP },
    });
    const batch = await prisma.stockBatch.create({
      data: {
        clientRequestId: randomUUID(),
        createdById: manager.id,
        lines: {
          create: {
            variantId: id,
            locationId: location.id,
            fromQuantity: 1,
            toQuantity: 2,
          },
        },
      },
    });

    const smaller = new TestShopify();
    smaller.addLocations(LOCATIONS[0]);
    smaller.fillCatalog(2);
    shopify.current = smaller;
    const run = await runImport();

    // One variant, one location, and the stock of variant 3 and of the shop.
    expect(run).toMatchObject({ status: "succeeded", rowsChanged: 6 });
    expect(await eventsOf(run.id)).toMatchObject([
      { data: { removed: { variants: 1, stockLevels: 4, locations: 1 } } },
    ]);
    expect((await findVariant(3)).deletedAt).not.toBeNull();
    expect(await available(1, SHOP)).toBeNull();
    expect(await available(1, MAIN)).toBe(1);
    expect(
      await prisma.location.findUnique({ where: { id: location.id } }),
    ).toMatchObject({ active: false });
    expect(
      await prisma.stockBatchLine.count({ where: { batchId: batch.id } }),
    ).toBe(1);
    expect((await runImport()).rowsChanged).toBe(0);

    connect();
    expect((await runImport()).rowsChanged).toBe(6);
    expect(await findVariant(3)).toMatchObject({ id, deletedAt: null });
    expect(await available(3, SHOP)).toBe(4);
  });
});

describe("the routes", () => {
  const post = (origin = APP_URL) =>
    new Request(`${APP_URL}/api/sync/import`, {
      method: "POST",
      headers: { origin },
    });
  const process = (id: string, origin?: string) =>
    PROCESS(post(origin), { params: Promise.resolve({ id }) });
  const read = () => GET(new Request(`${APP_URL}/api/sync/import`));

  async function expectError(
    response: Response | Promise<Response>,
    status: number,
    code: string,
  ) {
    const answer = await response;
    expect(answer.status).toBe(status);
    expect(await answer.json()).toMatchObject({
      error: { code, message: expect.any(String), fields: expect.any(Object) },
    });
  }

  test("a manager starts, processes and reads an import", async () => {
    connect();
    expect(await (await read()).json()).toEqual({ run: null });

    const started = await POST(post());
    expect(started.status).toBe(201);
    const { run } = (await started.json()) as SyncAnswer;
    if (!run) throw new Error("No run was returned.");
    expect(run).toMatchObject({ status: "running", phase: "starting" });

    const repeated = await POST(post());
    expect(repeated.status).toBe(200);
    expect(await repeated.json()).toEqual({ run });

    const processed = await process(run.id);
    expect(processed.status).toBe(200);
    expect(processed.headers.get("Cache-Control")).toBe("no-store");
    const answer = (await processed.json()) as ProcessAnswer;
    expect(answer).toMatchObject({
      run: { id: run.id, status: "succeeded" },
      nextRequestInSeconds: null,
    });
    expect(await (await read()).json()).toEqual({ run: answer.run });
  });

  test.each([
    ["no session", () => new Headers(), 401, "UNAUTHENTICATED"],
    ["a staff member", () => staffHeaders, 403, "FORBIDDEN"],
  ])("%s is refused", async (_name, headers, status, code) => {
    connect();
    const runId = await start();
    requestHeaders.current = headers();

    await expectError(POST(post()), status, code);
    await expectError(process(runId), status, code);
    await expectError(read(), status, code);
    expect(await prisma.syncRun.findMany()).toMatchObject([
      { status: "running", requestedAt: null },
    ]);
  });

  test("the module refuses staff too", async () => {
    connect();
    for (const call of [
      startImport(staff),
      getLatestImport(staff),
      processImport(staff, randomUUID()),
    ]) {
      await expect(call).rejects.toMatchObject({ status: 403 });
    }
  });

  test("another origin is refused", async () => {
    connect();
    const other = "https://attacker.example";
    await expectError(POST(post(other)), 403, "INVALID_ORIGIN");
    await expectError(process(randomUUID(), other), 403, "INVALID_ORIGIN");
    expect(await prisma.syncRun.count()).toBe(0);
  });

  test("a wrong or unknown run ID is refused", async () => {
    connect();
    await expectError(process("1"), 400, "INVALID_INPUT");
    await expectError(process(randomUUID()), 404, "SYNC_RUN_NOT_FOUND");
  });

  test("no run is created while Shopify is not set up", async () => {
    await expectError(POST(post()), 503, "SHOPIFY_NOT_CONNECTED");
    expect(await prisma.syncRun.count()).toBe(0);
  });
});

describe("the daily correction", () => {
  const SECRET = process.env.CRON_SECRET ?? "";
  const WEBHOOK_URL = `${APP_URL}/api/webhooks/shopify`;

  const call = (runId?: string, authorization = `Bearer ${SECRET}`) =>
    RECONCILE(
      new Request(
        `${APP_URL}/api/cron/reconcile${runId ? `?run=${runId}` : ""}`,
        { method: "POST", headers: { authorization } },
      ),
    );

  async function runDaily() {
    const answer = (await (await call()).json()) as DailyAnswer;
    expect(answer.nextRequestInSeconds).toBeNull();
    return answer;
  }

  /** Imports once, so that later runs only correct. */
  async function connectAndImport(variants: number) {
    const fake = connect({ variants });
    await fake.createMissingWebhooks(WEBHOOK_URL);
    await runImport();
    return fake;
  }

  test.each([
    ["no secret", ""],
    ["a wrong secret", "Bearer wrong"],
    ["the secret without its scheme", SECRET],
  ])("%s is refused", async (_name, authorization) => {
    connect();
    expect((await call(undefined, authorization)).status).toBe(401);
    expect(await prisma.syncRun.count()).toBe(0);
  });

  test("a wrong number is corrected and recorded once", async () => {
    const fake = await connectAndImport(3);
    fake.changeInShopify({ inventoryItemId: itemId(1), locationId: MAIN }, 90);

    const { runId, problems } = await runDaily();

    expect(problems).toEqual([]);
    expect(await available(1, MAIN)).toBe(90);
    const { id } = await findVariant(1);
    expect(
      await prisma.activityEvent.findMany({ where: { entityId: id } }),
    ).toMatchObject([
      {
        type: "stock_reconciled",
        actorType: "system",
        actorId: null,
        data: { fromQuantity: 1, toQuantity: 90 },
      },
    ]);
    expect(
      await prisma.syncRun.findUnique({ where: { id: runId } }),
    ).toMatchObject({ startedById: null, stockCorrected: 1 });

    await runDaily();
    expect(
      await prisma.activityEvent.count({ where: { entityId: id } }),
    ).toBe(1);
  });

  test("a run is continued with its ID", async () => {
    const fake = connect();
    fake.planNextImport({ runningReads: 1 });
    const first = (await (await call()).json()) as DailyAnswer;
    expect(first).toMatchObject({ nextRequestInSeconds: 3, problems: [] });

    const second = (await (await call(first.runId)).json()) as DailyAnswer;
    expect(second).toMatchObject({
      runId: first.runId,
      nextRequestInSeconds: null,
    });
    expect(await prisma.syncRun.count()).toBe(1);
  });

  test("more than 20 corrections are a problem", async () => {
    const fake = await connectAndImport(21);
    for (let number = 1; number <= 21; number += 1) {
      fake.changeInShopify(
        { inventoryItemId: itemId(number), locationId: MAIN },
        500,
      );
    }
    expect((await runDaily()).problems).toEqual([
      expect.stringContaining("21 stock numbers were wrong"),
    ]);
  });

  test("a failed run is a problem", async () => {
    silence("error");
    const fake = await connectAndImport(1);
    fake.planNextImport({ end: "cancelled" });
    expect((await runDaily()).problems).toEqual([
      expect.stringContaining("cancelled"),
    ]);
  });

  test("the activity feed can read every kind of import event", async () => {
    silence("error");
    const fake = await connectAndImport(1);
    fake.changeInShopify({ inventoryItemId: itemId(1), locationId: MAIN }, 90);
    await runDaily();
    fake.planNextImport({ end: "cancelled" });
    await runDaily();

    const { entries } = await getActivityPage(activityQuerySchema.parse({}));
    expect(entries.slice(0, 4).map(({ who, details }) => [who, details.type])).toEqual([
      ["Scheduled job", "import_failed"],
      ["Scheduled job", "import_completed"],
      ["Scheduled job", "stock_reconciled"],
      ["Import manager", "import_completed"],
    ]);
  });

  test("a missing webhook is registered again and reported", async () => {
    const fake = await connectAndImport(1);
    fake.webhooks.delete(`PRODUCTS_DELETE ${WEBHOOK_URL}`);

    expect((await runDaily()).problems).toEqual([
      expect.stringContaining("PRODUCTS_DELETE"),
    ]);
    expect(fake.webhooks.has(`PRODUCTS_DELETE ${WEBHOOK_URL}`)).toBe(true);
    expect((await runDaily()).problems).toEqual([]);
  });

  test("webhooks that cannot be checked do not hide the correction", async () => {
    silence("error");
    const fake = await connectAndImport(1);
    vi.spyOn(fake, "createMissingWebhooks").mockRejectedValue(new Error("No"));
    const { runId, problems } = await runDaily();
    expect(problems).toEqual([expect.stringContaining("could not be checked")]);
    expect(
      await prisma.syncRun.findUnique({ where: { id: runId } }),
    ).toMatchObject({ status: "succeeded" });
  });
});
