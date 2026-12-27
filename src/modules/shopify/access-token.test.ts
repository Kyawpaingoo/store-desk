import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  CLIENT_SECRET,
  config,
  json,
  stubShopify,
  timeoutError,
} from "../../../tests/support/shopify-http";
import { createAccessTokenSource } from "./access-token";

const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("the client credentials are sent in the body of one request", async () => {
  const { tokenRequests } = stubShopify([]);

  await createAccessTokenSource(config).get();

  expect(String(tokenRequests[0]?.body)).toBe(
    `grant_type=client_credentials&client_id=client-id-value&client_secret=${CLIENT_SECRET}`,
  );
  expect(tokenRequests[0]?.redirect).toBe("manual");
});

test("a token is reused until 10 minutes before it expires", async () => {
  const { tokenRequests } = stubShopify([]);
  const tokens = createAccessTokenSource(config);

  expect(await tokens.get()).toBe("token-1");
  vi.setSystemTime(Date.now() + 86_399_000 - 10 * MINUTE - 1);
  expect(await tokens.get()).toBe("token-1");
  vi.setSystemTime(Date.now() + 1);
  expect(await tokens.get()).toBe("token-2");
  expect(tokenRequests).toHaveLength(2);
});

test("callers at the same time share one request", async () => {
  const { tokenRequests } = stubShopify([]);
  const tokens = createAccessTokenSource(config);

  const received = await Promise.all([
    tokens.get(),
    tokens.get(),
    tokens.get(),
  ]);

  expect(received).toEqual(["token-1", "token-1", "token-1"]);
  expect(tokenRequests).toHaveLength(1);
});

test("a failed request is not cached", async () => {
  stubShopify([], (count) =>
    count === 1
      ? timeoutError()
      : json({ access_token: "token-2", expires_in: 86_399 }),
  );
  const tokens = createAccessTokenSource(config);

  await expect(tokens.get()).rejects.toMatchObject({ reason: "timeout" });
  expect(await tokens.get()).toBe("token-2");
});

test("a temporary failure of an early refresh keeps the valid token", async () => {
  const { tokenRequests } = stubShopify([], (count) =>
    count === 1
      ? json({ access_token: "token-1", expires_in: 86_399 })
      : timeoutError(),
  );
  const tokens = createAccessTokenSource(config);
  await tokens.get();

  vi.setSystemTime(Date.now() + 86_399_000 - 10 * MINUTE);
  expect(await tokens.get()).toBe("token-1");
  expect(await tokens.get()).toBe("token-1");
  expect(tokenRequests).toHaveLength(2);

  vi.setSystemTime(Date.now() + MINUTE);
  expect(await tokens.get()).toBe("token-1");
  expect(tokenRequests).toHaveLength(3);

  vi.setSystemTime(Date.now() + 9 * MINUTE);
  await expect(tokens.get()).rejects.toMatchObject({ reason: "timeout" });
});

test("a refused credential is reported while the old token is still valid", async () => {
  stubShopify([], (count) =>
    count === 1
      ? json({ access_token: "token-1", expires_in: 86_399 })
      : new Response("", { status: 400 }),
  );
  const tokens = createAccessTokenSource(config);
  await tokens.get();

  vi.setSystemTime(Date.now() + 86_399_000 - 10 * MINUTE);
  await expect(tokens.get()).rejects.toMatchObject({ code: "TOKEN_REFUSED" });
});

test("a discarded token is replaced, and a late discard keeps the new one", async () => {
  const { tokenRequests } = stubShopify([]);
  const tokens = createAccessTokenSource(config);
  await tokens.get();

  tokens.discard("token-1");
  expect(await tokens.get()).toBe("token-2");
  tokens.discard("token-1");
  expect(await tokens.get()).toBe("token-2");
  expect(tokenRequests).toHaveLength(2);
});

test.each([
  ["application_cannot_be_found", "The client ID is wrong."],
  ["shop_not_permitted", "The app and the store are in different"],
  ["something else", "Check the store domain, client ID and client secret."],
])("a refusal with %s is explained", async (code, message) => {
  stubShopify(
    [],
    () =>
      new Response(`<title>400 - Oauth error ${code}</title>`, { status: 400 }),
  );

  const error = await createAccessTokenSource(config)
    .get()
    .catch((reason: unknown) => reason);

  expect(error).toMatchObject({ code: "TOKEN_REFUSED", reason: null });
  expect((error as Error).message).toContain(message);
});

test.each([
  [503, "server_error"],
  [429, "throttled"],
])("status %i is a temporary failure", async (status, reason) => {
  stubShopify([], () => new Response("", { status }));

  await expect(createAccessTokenSource(config).get()).rejects.toMatchObject({
    reason,
  });
});

test("a response without a token is refused without quoting it", async () => {
  stubShopify([], () => json({ access_token: "", note: "private-text" }));

  const error = await createAccessTokenSource(config)
    .get()
    .catch((reason: unknown) => reason);

  expect(error).toMatchObject({ code: "UNREADABLE_RESPONSE" });
  expect((error as Error).message).not.toContain("private-text");
});
