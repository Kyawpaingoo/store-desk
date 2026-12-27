import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/stock/route";
import { prisma } from "@/db/client";
import { auth } from "@/lib/auth";
import { createUser } from "@/lib/create-user";
import type { ErrorBody } from "@/lib/errors";
import { listActiveLocations } from "@/modules/stock/locations";
import {
  SORT_DIRECTIONS,
  STOCK_PAGE_SIZE,
  STOCK_SORTS,
  type StockPage,
  type StockRow,
} from "@/modules/stock/stock-query";

const PASSWORD = "correct horse battery";
const VARIANT_COUNT = 650;
const TITLES = [
  "Grid 50% cotton",
  "Grid 50 cotton",
  "Grid snake_case",
  "Grid snakeXcase",
  "Grid back\\slash",
  "Grid 'Café' 日本 \"quoted\"",
];

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders.current),
}));

type Params = Record<string, string>;

let locationId: string;
let otherLocationId: string;
let inactiveLocationId: string;
let staffHeaders: Headers;
let managerHeaders: Headers;
let expected: StockRow[];

let nextShopifyNumber = 700_000_000_000;
const gid = (type: string) => `gid://shopify/${type}/${nextShopifyNumber++}`;

function get(params: Params = {}) {
  const search = new URLSearchParams({ location: locationId, ...params });
  return GET(new Request(`http://localhost:3000/api/stock?${search}`));
}

async function getPage(params: Params = {}) {
  const response = await get(params);
  expect(response.status).toBe(200);
  return (await response.json()) as StockPage;
}

async function getNextCursor(params: Params = {}) {
  const { nextCursor } = await getPage(params);
  if (!nextCursor) throw new Error("The list fits on one page.");
  return nextCursor;
}

async function getAllRows(params: Params) {
  const rows: StockRow[] = [];
  let cursor: string | null = null;
  do {
    const page: StockPage = await getPage(
      cursor ? { ...params, cursor } : params,
    );
    if (page.nextCursor) expect(page.rows).toHaveLength(STOCK_PAGE_SIZE);
    rows.push(...page.rows);
    cursor = page.nextCursor;
  } while (cursor);
  return rows;
}

async function expectBadRequest(params: Params, field: string, code: string) {
  const response = await get(params);
  expect(response.status).toBe(400);
  const body = (await response.json()) as ErrorBody;
  expect(body.error.code).toBe(code);
  expect(Object.keys(body.error.fields)).toEqual([field]);
}

async function signIn(role: "staff" | "manager") {
  const email = `grid-${role}@example.com`;
  await createUser({ email, name: `Grid ${role}`, role, password: PASSWORD });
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

const byId = (rows: StockRow[]) =>
  rows.toSorted((a, b) => (a.variantId < b.variantId ? -1 : 1));

beforeAll(async () => {
  const createLocation = async (name: string, active: boolean) => {
    const location = await prisma.location.create({
      data: { shopifyLocationId: gid("Location"), name, active },
    });
    return location.id;
  };
  locationId = await createLocation("Grid B", true);
  otherLocationId = await createLocation("Grid A", true);
  inactiveLocationId = await createLocation("Grid closed", false);

  const variants = Array.from({ length: VARIANT_COUNT }, (_, index) => ({
    id: randomUUID(),
    shopifyVariantId: gid("ProductVariant"),
    shopifyInventoryItemId: gid("InventoryItem"),
    shopifyProductId: gid("Product"),
    sku: index % 2 === 0 ? "" : `GRID-${index % 3}`,
    productTitle: TITLES[index % TITLES.length],
    variantTitle: index % 4 === 0 ? "Default Title" : `Size ${index % 4}`,
    tracked: index % 10 !== 3,
    deletedAt: index % 25 === 7 ? new Date() : null,
  }));
  await prisma.variant.createMany({ data: variants });

  const levels = variants.flatMap((variant, index) =>
    index % 3 === 1
      ? []
      : {
          variantId: variant.id,
          locationId,
          available: (index % 5) - 1,
          shopifyUpdatedAt: new Date("2026-12-01T00:00:00Z"),
          syncedAt: new Date(Date.UTC(2026, 11, 2, 3, 4, 5, 678 + (index % 2))),
        },
  );
  await prisma.stockLevel.createMany({
    data: [
      ...levels,
      ...variants.map(({ id }) => ({
        variantId: id,
        locationId: otherLocationId,
        available: 999,
        shopifyUpdatedAt: new Date("2026-12-01T00:00:00Z"),
      })),
    ],
  });

  // Other test files share this database, so their variants belong in the grid as well.
  const stored = await prisma.variant.findMany({
    where: { deletedAt: null },
    include: { stockLevels: { where: { locationId } } },
  });
  expected = stored.map(({ stockLevels: [level], ...variant }) => ({
    variantId: variant.id,
    sku: variant.sku,
    productTitle: variant.productTitle,
    variantTitle: variant.variantTitle,
    tracked: variant.tracked,
    available: level?.available ?? null,
    lastSyncedAt: level?.syncedAt.toISOString() ?? null,
  }));

  staffHeaders = await signIn("staff");
  managerHeaders = await signIn("manager");
  requestHeaders.current = staffHeaders;
});

afterAll(() => prisma.$disconnect());

describe("access", () => {
  test("no session gives 401, even with invalid input", async () => {
    requestHeaders.current = new Headers();
    try {
      const response = await get({ sort: "price" });
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({
        error: { code: "UNAUTHENTICATED", fields: {} },
      });
    } finally {
      requestHeaders.current = staffHeaders;
    }
  });

  test("staff and managers read the same rows", async () => {
    const staffPage = await getPage();
    requestHeaders.current = managerHeaders;
    try {
      expect(await getPage()).toEqual(staffPage);
    } finally {
      requestHeaders.current = staffHeaders;
    }
  });

  test("the response is not cached", async () => {
    expect((await get()).headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("paging", () => {
  const sortValue = {
    sku: (row: StockRow) => row.sku,
    product: (row: StockRow) => row.productTitle,
    variant: (row: StockRow) => row.variantTitle,
    available: (row: StockRow) => (row.tracked ? row.available : null),
    lastSynced: (row: StockRow) => row.lastSyncedAt,
  };

  // The test container sorts text by code point, as this comparison does for these values.
  const compare = (a: string | number, b: string | number) =>
    a === b ? 0 : a < b ? -1 : 1;

  test.each(
    STOCK_SORTS.flatMap((sort) =>
      SORT_DIRECTIONS.map((direction) => ({ sort, direction })),
    ),
  )("$sort $direction returns every row once", async ({ sort, direction }) => {
    const rows = await getAllRows({ sort, direction });

    const sign = direction === "asc" ? 1 : -1;
    const inOrder = expected.toSorted((first, second) => {
      const a = sortValue[sort](first);
      const b = sortValue[sort](second);
      if (a === null || b === null) {
        if (a !== b) return a === null ? 1 : -1;
        return sign * compare(first.variantId, second.variantId);
      }
      return (
        sign * (compare(a, b) || compare(first.variantId, second.variantId))
      );
    });
    expect(rows).toEqual(inOrder);
  });

  test.each(SORT_DIRECTIONS)(
    "available %s puts untracked and unstocked variants last",
    async (direction) => {
      const rows = await getAllRows({ sort: "available", direction });
      const hasQuantity = rows.map(
        (row) => row.tracked && row.available !== null,
      );

      expect(rows.some((row) => !row.tracked && row.available !== null)).toBe(
        true,
      );
      expect(hasQuantity.lastIndexOf(true)).toBeLessThan(
        hasQuantity.indexOf(false),
      );
    },
  );

  test("the test data crosses page boundaries inside equal values", () => {
    const largestGroup = (value: (row: StockRow) => unknown) =>
      Math.max(
        ...[...Map.groupBy(expected, value).values()].map((rows) => rows.length),
      );
    expect(largestGroup((row) => row.sku)).toBeGreaterThan(STOCK_PAGE_SIZE);
    expect(largestGroup(sortValue.available)).toBeGreaterThan(STOCK_PAGE_SIZE);
  });

  test("a full last page has no next cursor", async () => {
    const productTitle = "Exactly one page";
    await prisma.variant.createMany({
      data: Array.from({ length: STOCK_PAGE_SIZE }, () => ({
        shopifyVariantId: gid("ProductVariant"),
        shopifyInventoryItemId: gid("InventoryItem"),
        shopifyProductId: gid("Product"),
        sku: "",
        productTitle,
        variantTitle: "Default Title",
        tracked: true,
      })),
    });
    try {
      const page = await getPage({ search: productTitle });
      expect(page.rows).toHaveLength(STOCK_PAGE_SIZE);
      expect(page.nextCursor).toBeNull();
    } finally {
      await prisma.variant.deleteMany({ where: { productTitle } });
    }
  });
});

describe("filters", () => {
  test.each([
    ["50%", "Grid 50% cotton"],
    ["snake_case", "Grid snake_case"],
    ["back\\slash", "Grid back\\slash"],
    ["'café' 日本 \"q", "Grid 'Café' 日本 \"quoted\""],
  ])("search for %s matches it literally", async (search, productTitle) => {
    const rows = await getAllRows({ search });

    expect(byId(rows)).toEqual(
      byId(expected.filter((row) => row.productTitle === productTitle)),
    );
    expect(rows.length).toBeGreaterThan(0);
  });

  test("search matches part of a SKU in any case and ignores outer spaces", async () => {
    const rows = await getAllRows({ search: "  grid-1 " });

    expect(rows.length).toBeGreaterThan(0);
    expect(byId(rows)).toEqual(
      byId(expected.filter((row) => row.sku === "GRID-1")),
    );
  });

  test("an empty search returns everything", async () => {
    expect(await getAllRows({ search: " " })).toHaveLength(expected.length);
  });

  test.each([-1, 0, 2])(
    "at or below %i leaves out untracked variants and variants without a level",
    async (maxQuantity) => {
      const rows = await getAllRows({ maxQuantity: String(maxQuantity) });

      expect(rows.length).toBeGreaterThan(0);
      expect(byId(rows)).toEqual(
        byId(
          expected.filter(
            (row) =>
              row.tracked &&
              row.available !== null &&
              row.available <= maxQuantity,
          ),
        ),
      );
    },
  );

  test("search and quantity apply together", async () => {
    const rows = await getAllRows({ search: "GRID-0", maxQuantity: "1" });

    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every(
        ({ sku, available }) =>
          sku === "GRID-0" && available !== null && available <= 1,
      ),
    ).toBe(true);
  });

  test("quantities belong to the requested location", async () => {
    const { rows } = await getPage({
      location: otherLocationId,
      sort: "available",
    });

    expect(rows.every((row) => row.available === 999)).toBe(true);
  });
});

describe("refused input", () => {
  test.each<[string, Params, string]>([
    ["a location that is not a UUID", { location: "1" }, "location"],
    ["an unknown sort", { sort: "price" }, "sort"],
    ["an unknown direction", { direction: "up" }, "direction"],
    ["a decimal quantity", { maxQuantity: "1.5" }, "maxQuantity"],
    ["an empty quantity", { maxQuantity: "" }, "maxQuantity"],
    ["a quantity above 32 bits", { maxQuantity: "2147483648" }, "maxQuantity"],
    ["a long search", { search: "a".repeat(101) }, "search"],
    ["a null character", { search: "a\0b" }, "search"],
  ])("%s gives 400", async (_, params, field) => {
    await expectBadRequest(params, field, "INVALID_INPUT");
  });

  test("a missing location gives 400", async () => {
    const response = await GET(new Request("http://localhost:3000/api/stock"));
    expect(response.status).toBe(400);
  });

  test("an unknown or inactive location gives 404", async () => {
    for (const location of [randomUUID(), inactiveLocationId]) {
      const response = await get({ location });
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({
        error: { code: "LOCATION_NOT_FOUND" },
      });
    }
  });
});

describe("refused cursors", () => {
  const list = { sort: "sku", search: "grid", maxQuantity: "3" };

  test.each<[string, Params]>([
    ["sort", { sort: "product" }],
    ["direction", { direction: "desc" }],
    ["search", { search: "Grid" }],
    ["quantity", { maxQuantity: "2" }],
  ])("a cursor from another %s gives 400", async (_, change) => {
    const cursor = await getNextCursor(list);
    await expectBadRequest(
      { ...list, ...change, cursor },
      "cursor",
      "INVALID_CURSOR",
    );
  });

  test("a cursor from another location gives 400", async () => {
    const cursor = await getNextCursor();
    await expectBadRequest(
      { location: otherLocationId, cursor },
      "cursor",
      "INVALID_CURSOR",
    );
  });

  test.each(["", "not-a-cursor", "bnVsbA", "W10"])(
    "the cursor %j gives 400",
    async (cursor) => {
      await expectBadRequest({ cursor }, "cursor", "INVALID_CURSOR");
    },
  );

  test.each<[string, string, unknown]>([
    ["sku", "value", "a\0b"],
    ["sku", "value", null],
    ["available", "value", "1"],
    ["available", "value", 2 ** 31],
    ["lastSynced", "value", "0000-01-01T00:00:00Z"],
    ["lastSynced", "value", "now"],
    ["sku", "id", "1"],
  ])("a %s cursor with the %s %j gives 400", async (sort, part, replacement) => {
    const original = await getNextCursor({ sort });
    const content = JSON.parse(
      Buffer.from(original, "base64url").toString(),
    ) as unknown[];
    content[part === "value" ? 1 : 2] = replacement;
    const cursor = Buffer.from(JSON.stringify(content)).toString("base64url");

    await expectBadRequest({ sort, cursor }, "cursor", "INVALID_CURSOR");
  });
});

test("the location list has active locations in name order", async () => {
  const locations = await listActiveLocations();

  expect(locations.filter(({ name }) => name.startsWith("Grid"))).toEqual([
    { id: otherLocationId, name: "Grid A" },
    { id: locationId, name: "Grid B" },
  ]);
});
