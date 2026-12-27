import { afterEach, describe, expect, test, vi } from "vitest";
import {
  config,
  json,
  stubShopify,
  timeoutError,
} from "../../../tests/support/shopify-http";
import { writeStock } from "./inventory-write";
import type { StockChange } from "./shopify-client";
import { createTransport } from "./transport";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));

const change: StockChange = {
  inventoryItemId: "gid://shopify/InventoryItem/1",
  locationId: "gid://shopify/Location/2",
  quantity: 20,
  changeFromQuantity: 12,
  idempotencyKey: "0d9c1f3e-6a52-4c7e-9d55-7b1f0c0a4e11",
};

const payload = (group: unknown, ...codes: (string | null)[]) => () =>
  json({
    data: {
      inventorySetQuantities: {
        inventoryAdjustmentGroup: group,
        userErrors: codes.map((code) => ({ code })),
      },
    },
  });
const refused = (code: string | null) => payload(null, code);

function send(
  answers: Parameters<typeof stubShopify>[0],
  input: StockChange = change,
) {
  const stub = stubShopify(answers);
  return { ...stub, result: writeStock(createTransport(config), input) };
}

afterEach(() => vi.unstubAllGlobals());

test("one line is sent with the key and the number the user saw", async () => {
  const { calls, result } = send([
    payload({ createdAt: "2026-12-27T12:00:00Z" }),
  ]);

  expect(await result).toEqual({
    status: "applied",
    changedAt: new Date("2026-12-27T12:00:00Z"),
  });
  const { query, variables } = JSON.parse(calls[0]?.body ?? "");
  expect(variables).toEqual(change);
  expect(query).toContain("@idempotent(key: $idempotencyKey)");
  expect(query).toContain("$changeFromQuantity: Int!");
  expect(query.match(/inventoryItemId: \$/g)).toHaveLength(1);
});

test("the same number again is applied without a time", async () => {
  const { result } = send([payload(null)], { ...change, quantity: 12 });

  expect(await result).toEqual({ status: "applied", changedAt: null });
});

test.each([
  ["CHANGE_FROM_QUANTITY_STALE", { status: "stale" }],
  [
    "IDEMPOTENCY_CONCURRENT_REQUEST",
    { status: "unknown", reason: "concurrent_request" },
  ],
  [
    "IDEMPOTENCY_PREVIOUS_ATTEMPT_FAILED",
    { status: "rejected", code: "IDEMPOTENCY_PREVIOUS_ATTEMPT_FAILED" },
  ],
  [
    "IDEMPOTENCY_KEY_PARAMETER_MISMATCH",
    { status: "rejected", code: "IDEMPOTENCY_KEY_PARAMETER_MISMATCH" },
  ],
  ["INVALID_LOCATION", { status: "rejected", code: "INVALID_LOCATION" }],
  [null, { status: "rejected", code: "UNSPECIFIED" }],
])("the code %s", async (code, expected) => {
  expect(await send([refused(code)]).result).toEqual(expected);
});

test.each([
  ["timeout", timeoutError],
  ["network", () => new TypeError("fetch failed")],
  ["server_error", () => new Response("", { status: 500 })],
  ["unreadable_response", () => new Response("{")],
  ["unreadable_response", payload(null)],
])("%s is unknown and is sent once", async (reason, answer) => {
  const { calls, result } = send([answer]);

  expect(await result).toEqual({ status: "unknown", reason });
  expect(calls).toHaveLength(1);
});

test("throttling that does not end is unknown", async () => {
  const tooMany = () => new Response("", { status: 429 });
  const { result } = send([tooMany, tooMany, tooMany, tooMany]);

  expect(await result).toEqual({ status: "unknown", reason: "throttled" });
});

const denied = (data: unknown, path?: string[]) => () =>
  json({ data, errors: [{ path, extensions: { code: "ACCESS_DENIED" } }] });
const group = { createdAt: "2026-12-27T12:00:00Z" };

test.each([
  ["a recorded change", { inventoryAdjustmentGroup: group, userErrors: [] }],
  [
    "an unreadable change",
    { inventoryAdjustmentGroup: null, userErrors: [] },
  ],
])("an error next to %s is unknown", async (_name, inventorySetQuantities) => {
  const { result } = send([
    denied({ inventorySetQuantities }, [
      "inventorySetQuantities",
      "inventoryAdjustmentGroup",
    ]),
  ]);

  expect(await result).toEqual({ status: "unknown", reason: "server_error" });
});

test("throttling next to a recorded change is unknown and is not sent again", async () => {
  const { calls, result } = send([
    () =>
      json({
        data: { inventorySetQuantities: { inventoryAdjustmentGroup: group } },
        errors: [{ extensions: { code: "THROTTLED" } }],
      }),
  ]);

  expect(await result).toEqual({ status: "unknown", reason: "server_error" });
  expect(calls).toHaveLength(1);
});

test.each([
  ["ACCESS_DENIED", denied({ inventorySetQuantities: null })],
  ["ACCESS_DENIED", denied(null)],
  ["ACCESS_DENIED", denied(undefined)],
  ["HTTP_403", () => new Response("", { status: 403 })],
])("%s before the write ran is not_run", async (code, answer) => {
  expect(await send([answer]).result).toEqual({ status: "not_run", code });
});

test("a refused token or credential is not_run", async () => {
  const unauthorized = () => new Response("", { status: 401 });
  expect(await send([unauthorized, unauthorized]).result).toEqual({
    status: "not_run",
    code: "UNAUTHORIZED",
  });

  stubShopify([], () => new Response("", { status: 400 }));
  expect(await writeStock(createTransport(config), change)).toEqual({
    status: "not_run",
    code: "TOKEN_REFUSED",
  });
});

describe("input that is never sent", () => {
  test.each([
    ["changeFromQuantity", { ...change, changeFromQuantity: null }],
    ["changeFromQuantity", { ...change, changeFromQuantity: undefined }],
    ["quantity", { ...change, quantity: 1.5 }],
    ["quantity", { ...change, quantity: -1 }],
    ["quantity", { ...change, quantity: 1_000_001 }],
    ["idempotencyKey", { ...change, idempotencyKey: "" }],
    ["inventoryItemId", { ...change, inventoryItemId: "1" }],
    ["expected one line", [change, change]],
  ])("%s", async (field, input) => {
    const { calls, result } = send([], input as StockChange);

    await expect(result).rejects.toThrow(`Invalid stock change: ${field}`);
    expect(calls).toHaveLength(0);
  });

  test("the type refuses a missing number", () => {
    // @ts-expect-error null would turn Shopify's stale check off.
    const invalid: StockChange = { ...change, changeFromQuantity: null };
    expect(invalid.changeFromQuantity).toBeNull();
  });
});
