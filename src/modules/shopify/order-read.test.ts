import { afterEach, expect, test, vi } from "vitest";
import { config, json, stubShopify } from "../../../tests/support/shopify-http";
import { orderSearch } from "./order-range";
import { readOrders } from "./order-read";
import { createTransport } from "./transport";

const range = {
  from: new Date("2026-11-30T17:00:00Z"),
  to: new Date("2026-12-28T17:00:00Z"),
};
const variantId = "gid://shopify/ProductVariant/1";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
afterEach(() => vi.unstubAllGlobals());

const line = (currentQuantity: number, id: string | null = variantId) => ({
  currentQuantity,
  variant: id && { id },
});
const page = (nodes: unknown[], endCursor: string | null = null) => ({
  pageInfo: { hasNextPage: endCursor !== null, endCursor },
  nodes,
});
const order = (createdAt: string, lineItems: unknown, cancelledAt?: string) => ({
  id: "gid://shopify/Order/7",
  createdAt,
  cancelledAt: cancelledAt ?? null,
  lineItems,
});
const variablesOf = (call?: { body: string }) =>
  JSON.parse(call?.body ?? "{}").variables;

test("every page of orders and of lines is read", async () => {
  const { calls } = stubShopify([
    () =>
      json({
        data: {
          orders: page(
            [order("2026-12-01T00:00:00Z", page([line(3)], "line-1"))],
            "order-1",
          ),
        },
      }),
    () => json({ data: { order: { lineItems: page([line(2)], "line-2") } } }),
    () => json({ data: { order: { lineItems: page([line(0, null)]) } } }),
    () =>
      json({
        data: {
          orders: page([
            order("2026-12-02T00:00:00Z", page([line(1)]), "2026-12-03T00:00:00Z"),
          ]),
        },
      }),
  ]);

  expect(await readOrders(createTransport(config), range)).toEqual([
    {
      createdAt: new Date("2026-12-01T00:00:00Z"),
      cancelled: false,
      lines: [
        { variantId, units: 3 },
        { variantId, units: 2 },
        { variantId: null, units: 0 },
      ],
    },
    {
      createdAt: new Date("2026-12-02T00:00:00Z"),
      cancelled: true,
      lines: [{ variantId, units: 1 }],
    },
  ]);
  const search =
    "created_at:>='2026-11-30T17:00:00Z' created_at:<'2026-12-28T17:00:00Z'";
  expect(calls.map(variablesOf)).toEqual([
    { search, after: null },
    { id: "gid://shopify/Order/7", after: "line-1" },
    { id: "gid://shopify/Order/7", after: "line-2" },
    { search, after: "order-1" },
  ]);
});

test("the start of the range is included and the end is not", async () => {
  stubShopify([
    () =>
      json({
        data: {
          orders: page(
            [
              "2026-11-30T16:59:59Z",
              "2026-11-30T17:00:00Z",
              "2026-12-28T16:59:59Z",
              "2026-12-28T17:00:00Z",
            ].map((time) => order(time, page([]))),
          ),
        },
      }),
  ]);

  const orders = await readOrders(createTransport(config), range);

  expect(orders.map(({ createdAt }) => createdAt.toISOString())).toEqual([
    "2026-11-30T17:00:00.000Z",
    "2026-12-28T16:59:59.000Z",
  ]);
});

test("a range with milliseconds is searched in wider whole seconds", () => {
  expect(
    orderSearch({
      from: new Date("2026-12-01T00:00:00.900Z"),
      to: new Date("2026-12-02T00:00:00.100Z"),
    }),
  ).toBe("created_at:>='2026-12-01T00:00:00Z' created_at:<'2026-12-02T00:00:01Z'");
});

test("a range that does not end after its start is refused", async () => {
  const { calls } = stubShopify([]);

  await expect(
    readOrders(createTransport(config), { from: range.to, to: range.from }),
  ).rejects.toThrow(RangeError);
  expect(calls).toHaveLength(0);
});

const NOT_APPROVED = "This app is not approved to access the Order object.";

test.each([
  [
    "a missing scope",
    { message: "Access denied", extensions: { code: "ACCESS_DENIED" } },
    "ORDERS_SCOPE_MISSING",
    "read_orders",
  ],
  [
    "missing approval with a code",
    { message: NOT_APPROVED, extensions: { code: "ACCESS_DENIED" } },
    "ORDERS_NOT_APPROVED",
    "Protected customer data",
  ],
  [
    "missing approval without a code",
    { message: NOT_APPROVED },
    "ORDERS_NOT_APPROVED",
    "Protected customer data",
  ],
])("%s says what to do and is not sent again", async (_name, error, code, help) => {
  const { calls } = stubShopify([
    () => json({ data: { orders: null }, errors: [error] }),
  ]);

  await expect(readOrders(createTransport(config), range)).rejects.toMatchObject({
    code,
    reason: null,
    message: expect.stringContaining(help),
  });
  expect(calls).toHaveLength(1);
});

test("a next page without a cursor is an unreadable answer", async () => {
  const broken = () =>
    json({
      data: {
        orders: { pageInfo: { hasNextPage: true, endCursor: null }, nodes: [] },
      },
    });
  stubShopify([broken, broken, broken, broken]);

  await expect(readOrders(createTransport(config), range)).rejects.toMatchObject({
    reason: "unreadable_response",
  });
});

test("only dates and line items are asked for", async () => {
  const { calls } = stubShopify([() => json({ data: { orders: page([]) } })]);
  await readOrders(createTransport(config), range);

  expect(calls[0]?.body).not.toMatch(
    /customer|email|phone|address|\bname\b|note/i,
  );
});
