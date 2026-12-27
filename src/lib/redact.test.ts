import { describe, expect, test } from "vitest";
import { redact, redactText } from "./redact";

const REDACTED = "[redacted]";

test.each([
  "password",
  "accessToken",
  "X-Shopify-Access-Token",
  "SHOPIFY_CLIENT_SECRET",
  "set-cookie",
  "Authorization",
  "X-Shopify-Hmac-Sha256",
  "DATABASE_URL",
  "SENTRY_DSN",
  "body",
  "rawBody",
])("the value of %s is hidden", (key) => {
  expect(redact({ [key]: "sensitive" })).toEqual({ [key]: REDACTED });
});

test("nested objects, arrays and headers are covered", () => {
  expect(
    redact({
      items: [{ token: "sensitive", id: 1 }],
      headers: new Headers({ cookie: "sensitive", accept: "text/html" }),
    }),
  ).toEqual({
    items: [{ token: REDACTED, id: 1 }],
    headers: { cookie: REDACTED, accept: "text/html" },
  });
});

test("ordinary fields are kept", () => {
  const fields = { requestId: "r1", batchId: "b1", idempotencyKey: "k1" };
  expect(redact(fields)).toEqual(fields);
});

describe("text", () => {
  test("credentials inside a URL are hidden", () => {
    expect(redactText("connect postgresql://app:hunter2@db:5432/app")).toBe(
      "connect postgresql://[redacted]@db:5432/app",
    );
  });

  test.each([
    ["postgresql://app:p@ss@db/app", "postgresql://[redacted]@db/app"],
    ["postgresql://app:p@s/s@db/app", "postgresql://[redacted]@db/app"],
    ['{"password":"x y","id":1}', '{"password":"[redacted]","id":1}'],
    ['{"password":"a\\"b","id":1}', '{"password":"[redacted]","id":1}'],
    [
      String.raw`"{\"password\":\"x\",\"id\":1}"`,
      String.raw`"{\"password\":\"[redacted]\",\"id\":1}"`,
    ],
    ["{ password: 'x' }", "{ password: '[redacted]' }"],
    ['{"password":"cut off', '{"password":"[redacted]"'],
    ["client_secret=x&grant_type=y", "client_secret=[redacted]&grant_type=y"],
    ["GET /orders?token=x&page=2", "GET /orders?token=[redacted]&page=2"],
    ["Cookie: a=1; b=2\nHost: x", "Cookie: [redacted]\nHost: x"],
    ["set-cookie=a=1; Path=/", "set-cookie=[redacted]"],
    [
      "__Secure-better-auth.session_token=x.y; theme=dark",
      "__Secure-better-auth.session_token=[redacted]; theme=dark",
    ],
  ])("%s", (text, expected) => {
    expect(redactText(text)).toBe(expected);
  });

  test.each([
    "at check (D:\\app\\session-token.ts:12:5)",
    "at run (file:///app/node_modules/@prisma/client/index.js:3:1)",
    "BETTER_AUTH_SECRET is missing",
    "https://stockdesk.example/stock?page=2",
  ])("%s is kept", (text) => {
    expect(redactText(text)).toBe(text);
  });

  test("a long text is handled quickly", () => {
    const startedAt = performance.now();
    redactText("a".repeat(200_000));
    redactText("token".repeat(40_000));
    redactText("a://b:".repeat(40_000));
    redactText("token=".repeat(40_000));
    expect(performance.now() - startedAt).toBeLessThan(1000);
  });

  test("bearer and Shopify tokens are hidden", () => {
    expect(redactText("Bearer abc.def shpat_0123abcd")).toBe(
      "Bearer [redacted] [redacted]",
    );
  });
});

test("errors keep their message and stack without credentials", () => {
  const error = new Error("failed for postgresql://app:hunter2@db/app", {
    cause: new Error("Bearer abc"),
  });

  const text = JSON.stringify(redact({ error }));

  expect(text).toContain("failed for");
  expect(text).toContain("redact.test.ts");
  expect(text).not.toContain("hunter2");
  expect(text).not.toContain("Bearer abc");
});

test("circular values and bigint can be written as JSON", () => {
  const value: Record<string, unknown> = { total: BigInt(10) };
  value.self = value;

  expect(redact(value)).toEqual({ total: "10", self: "[circular]" });
});
