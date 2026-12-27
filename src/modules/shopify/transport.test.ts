import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import {
  CLIENT_SECRET,
  config,
  json,
  stubShopify,
  timeoutError,
} from "../../../tests/support/shopify-http";
import { graphql } from "./graphql-document";
import { ShopifyError } from "./shopify-error";
import { createTransport } from "./transport";

const waits = vi.hoisted(() => [] as number[]);
vi.mock("node:timers/promises", () => ({
  setTimeout: async (ms: number) => {
    waits.push(ms);
  },
}));

const operation = { document: graphql`document`, schema: z.object({ ok: z.boolean() }) };
const read = { ...operation, kind: "read" } as const;
const write = { ...operation, kind: "write" } as const;

const good = () => json({ data: { ok: true } });
const throttled = () =>
  json({
    errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }],
    extensions: {
      cost: {
        requestedQueryCost: 500,
        actualQueryCost: null,
        throttleStatus: {
          maximumAvailable: 2000,
          currentlyAvailable: 100,
          restoreRate: 100,
        },
      },
    },
  });

beforeEach(() => {
  waits.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a request goes to the pinned version with the token", async () => {
  const { calls } = stubShopify([good]);

  const answer = await createTransport(config)(read);

  expect(answer).toEqual({ data: { ok: true }, apiVersion: "2026-10" });
  expect(calls).toEqual([
    {
      url: "https://example.myshopify.com/admin/api/2026-10/graphql.json",
      token: "token-1",
      body: '{"query":"document"}',
    },
  ]);
});

test("after a 401 the token is refreshed once and the request sent once more", async () => {
  const { calls } = stubShopify([() => new Response("", { status: 401 }), good]);

  await createTransport(config)(write);

  expect(calls.map((call) => call.token)).toEqual(["token-1", "token-2"]);
});

test("a second 401 is a refusal", async () => {
  const unauthorized = () => new Response("", { status: 401 });
  const { calls } = stubShopify([unauthorized, unauthorized]);

  await expect(createTransport(config)(read)).rejects.toMatchObject({
    code: "UNAUTHORIZED",
    reason: null,
  });
  expect(calls).toHaveLength(2);
});

test("requests that get a 401 together share one new token", async () => {
  const unauthorized = () => new Response("", { status: 401 });
  const { tokenRequests } = stubShopify([
    unauthorized,
    unauthorized,
    good,
    good,
  ]);
  const send = createTransport(config);

  await Promise.all([send(read), send(read)]);

  expect(tokenRequests).toHaveLength(2);
});

test("every request has a time limit", async () => {
  vi.spyOn(AbortSignal, "timeout").mockImplementation(() =>
    AbortSignal.abort(timeoutError()),
  );
  stubShopify([]);
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
  });

  await expect(createTransport(config)(write)).rejects.toMatchObject({
    code: "TIMEOUT",
    reason: "timeout",
  });
  expect(AbortSignal.timeout).toHaveBeenCalledWith(10_000);
});

test.each([
  ["a timeout", timeoutError, "timeout"],
  ["a network failure", () => new TypeError("fetch failed"), "network"],
  ["a 5xx", () => new Response("", { status: 502 }), "server_error"],
  ["a web page", () => new Response("<html>"), "unreadable_response"],
  ["other data", () => json({ data: { ok: 1 } }), "unreadable_response"],
  [
    "an internal error",
    () => json({ errors: [{ extensions: { code: "INTERNAL_SERVER_ERROR" } }] }),
    "server_error",
  ],
  [
    "an unlisted code",
    () => json({ errors: [{ extensions: { code: "NEW_CODE" } }] }),
    "server_error",
  ],
  [
    "a top-level concurrent request",
    () =>
      json({
        errors: [{ extensions: { code: "IDEMPOTENCY_CONCURRENT_REQUEST" } }],
      }),
    "server_error",
  ],
  [
    "a body that stops after the headers",
    () =>
      new Response(
        new ReadableStream({
          start: (controller) => controller.error(timeoutError()),
        }),
      ),
    "timeout",
  ],
  [
    "an error without a code",
    () => json({ errors: [{ message: "Something" }] }),
    "server_error",
  ],
])(
  "after %s a write is not sent again, and a read is",
  async (_name, answer, reason) => {
    const forWrite = stubShopify([answer]);
    await expect(createTransport(config)(write)).rejects.toMatchObject({
      reason,
    });
    expect(forWrite.calls).toHaveLength(1);

    const forRead = stubShopify([answer, good]);
    await createTransport(config)(read);
    expect(forRead.calls).toHaveLength(2);
  },
);

test("a throttled write is sent again with the same body after the bucket refills", async () => {
  const { calls } = stubShopify([throttled, good]);

  await createTransport(config)({ ...write, variables: { key: "k1" } });

  expect(waits).toEqual([4000]);
  expect(calls[1]?.body).toBe(calls[0]?.body);
});

test("the back-off grows and stops after 4 attempts", async () => {
  const tooMany = () => new Response("", { status: 429 });
  const { calls } = stubShopify([tooMany, tooMany, tooMany, tooMany]);

  await expect(createTransport(config)(write)).rejects.toMatchObject({
    code: "THROTTLED",
    reason: "throttled",
  });
  expect(calls).toHaveLength(4);
  expect(waits).toEqual([1000, 2000, 4000]);
});

test("a long Retry-After is capped", async () => {
  stubShopify([
    () => new Response("", { status: 429, headers: { "Retry-After": "600" } }),
    good,
  ]);

  await createTransport(config)(read);

  expect(waits).toEqual([10_000]);
});

test.each([
  [
    "ACCESS_DENIED",
    () =>
      json({
        data: null,
        errors: [{ extensions: { code: "ACCESS_DENIED" } }],
      }),
  ],
  ["HTTP_403", () => new Response("", { status: 403 })],
  ["HTTP_307", () => new Response("", { status: 307 })],
])("%s is a refusal and is not sent again", async (code, answer) => {
  const { calls } = stubShopify([answer]);

  await expect(createTransport(config)(read)).rejects.toMatchObject({
    code,
    reason: null,
  });
  expect(calls).toHaveLength(1);
});

test("a read denied for one field is a refusal, because a read changes nothing", async () => {
  stubShopify([
    () =>
      json({
        data: { shop: {}, orders: null },
        errors: [{ extensions: { code: "ACCESS_DENIED" } }],
      }),
  ]);
  await expect(createTransport(config)(read)).rejects.toMatchObject({
    code: "ACCESS_DENIED",
    reason: null,
  });
});

test("only a tagged operation without interpolation can be sent", () => {
  const send = createTransport(config);
  const fields = "id";
  const attempts = [
    // @ts-expect-error it starts with an interpolation
    () => send({ ...read, document: `${fields} query A { shop { name } }` }),
    // @ts-expect-error it starts with a comment
    () => send({ ...read, document: "# A\nquery A { shop { name } }" }),
    // @ts-expect-error it has an early interpolation
    () => send({ ...read, document: `query ${fields} { shop { name } }` }),
    // @ts-expect-error the tag takes no interpolation
    () => graphql`query A { shop { ${fields} } }`,
  ];
  expect(attempts).toHaveLength(4);
});

test("another served version is logged once", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const newer = () =>
    json(
      { data: { ok: true } },
      { headers: { "X-Shopify-API-Version": "2027-01" } },
    );
  stubShopify([newer, newer]);
  const send = createTransport(config);

  expect((await send(read)).apiVersion).toBe("2027-01");
  await send(read);

  expect(warn).toHaveBeenCalledTimes(1);
  expect(String(warn.mock.calls[0]?.[0])).toContain("2027-01");
});

test("no error or log holds a credential", async () => {
  const token = "shpat_private";
  const lines: string[] = [];
  for (const level of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((line) => {
      lines.push(String(line));
    });
  }
  const leaks = [
    () => new TypeError(`Invalid header value ${token} ${CLIENT_SECRET}`),
    () => new Response(`${token} ${CLIENT_SECRET}`, { status: 500 }),
    () => json({ errors: [{ message: token, extensions: { code: "X" } }] }),
    () => new Response(`${token} ${CLIENT_SECRET}`),
    () => new Response(token, { status: 403 }),
  ];

  for (const leak of leaks) {
    stubShopify([leak], () =>
      json({ access_token: token, expires_in: 86_399 }),
    );
    const error = await createTransport(config)(write).catch(
      (reason: unknown) => reason,
    );
    if (!(error instanceof ShopifyError)) throw error;
    lines.push(
      `${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`,
    );
  }

  const output = lines.join("\n");
  expect(lines).toHaveLength(leaks.length);
  for (const secret of [token, CLIENT_SECRET, config.clientId]) {
    expect(output).not.toContain(secret);
  }
});
