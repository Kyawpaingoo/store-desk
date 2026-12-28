import { describe, expect, test } from "vitest";
import { parseEnv } from "./env-schema";

const local = {
  DATABASE_URL: "postgresql://app:db-password@localhost:5432/app",
  DIRECT_URL: "postgresql://app:db-password@localhost:5432/app",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

const deployed = {
  ...local,
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://stockdesk.example",
  SHOPIFY_STORE_DOMAIN: "example.myshopify.com",
  SHOPIFY_CLIENT_ID: "client-id",
  SHOPIFY_CLIENT_SECRET: "client-secret",
  SHOPIFY_API_VERSION: "2026-10",
};

function messageFrom(source: Record<string, string | undefined>) {
  try {
    parseEnv(source);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("parseEnv accepted the values");
}

describe("local", () => {
  test("Shopify is optional", () => {
    expect(() => parseEnv(local)).not.toThrow();
  });

  test("it stays optional for a production build on a loopback address", () => {
    expect(() => parseEnv({ ...local, NODE_ENV: "production" })).not.toThrow();
  });
});

describe("deployed", () => {
  test("a complete environment is accepted", () => {
    expect(parseEnv(deployed).SHOPIFY_API_VERSION).toBe("2026-10");
  });

  test.each([
    "SHOPIFY_STORE_DOMAIN",
    "SHOPIFY_CLIENT_ID",
    "SHOPIFY_CLIENT_SECRET",
    "SHOPIFY_API_VERSION",
  ])("%s is required", (name) => {
    expect(messageFrom({ ...deployed, [name]: undefined })).toBe(
      `Invalid environment: ${name} is missing`,
    );
  });

  test("http is refused", () => {
    expect(
      messageFrom({ ...deployed, BETTER_AUTH_URL: "http://stockdesk.example" }),
    ).toContain("BETTER_AUTH_URL must use https");
  });
});

describe("on Vercel", () => {
  test("a complete environment is accepted", () => {
    expect(() => parseEnv({ ...deployed, VERCEL: "1" })).not.toThrow();
  });

  test.each(["http://localhost:3000", "https://127.0.0.1", "http://[::1]"])(
    "%s is refused and does not skip the deployed values",
    (url) => {
      const message = messageFrom({
        ...local,
        BETTER_AUTH_URL: url,
        NODE_ENV: "production",
        VERCEL: "1",
      });

      expect(message).toContain("BETTER_AUTH_URL must be the public address");
      expect(message).toContain("SHOPIFY_CLIENT_SECRET is missing");
    },
  );
});

test("every missing variable is named", () => {
  const message = messageFrom({});

  for (const name of Object.keys(local)) {
    expect(message).toContain(`${name} is missing`);
  }
});

test("an empty value counts as missing", () => {
  expect(messageFrom({ ...local, BETTER_AUTH_SECRET: "" })).toBe(
    "Invalid environment: BETTER_AUTH_SECRET is missing",
  );
});

test("the secret of the scheduled jobs is optional, but never short", () => {
  expect(parseEnv({ ...local, CRON_SECRET: "" }).CRON_SECRET).toBeUndefined();
  expect(messageFrom({ ...local, CRON_SECRET: "short" })).toContain(
    "CRON_SECRET must be at least",
  );
});

test("invalid values are never printed", () => {
  const message = messageFrom({
    ...local,
    DATABASE_URL: "mysql://root:hunter2@db",
    BETTER_AUTH_SECRET: "short-secret",
    SHOPIFY_API_VERSION: "2020-01",
  });

  expect(message).toContain("DATABASE_URL must be a PostgreSQL URL");
  expect(message).toContain("BETTER_AUTH_SECRET must be at least");
  for (const value of ["hunter2", "short-secret", "2020-01"]) {
    expect(message).not.toContain(value);
  }
});
