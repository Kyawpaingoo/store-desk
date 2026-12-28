import { afterEach, describe, expect, test, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { testEnv } from "../../../tests/support/test-env";
import { shopifyConfigFrom } from "./config";
import { ORDERS_SCOPE, REQUIRED_SCOPES, findMissingScopes } from "./scopes";

afterEach(() => vi.unstubAllEnvs());

const complete = {
  SHOPIFY_STORE_DOMAIN: "example.myshopify.com",
  SHOPIFY_CLIENT_ID: "id",
  SHOPIFY_CLIENT_SECRET: "private-value",
  SHOPIFY_API_VERSION: "2026-10",
} as const;

describe("configuration", () => {
  test("a complete one is accepted", () => {
    expect(shopifyConfigFrom(complete).storeDomain).toBe(
      "example.myshopify.com",
    );
  });

  test("missing variables are named without values", () => {
    const read = () =>
      shopifyConfigFrom({ ...complete, SHOPIFY_CLIENT_ID: undefined });

    expect(read).toThrow(AppError);
    expect(read).toThrow(
      "Shopify is not connected. Missing: SHOPIFY_CLIENT_ID.",
    );
    expect(read).not.toThrow("private-value");
  });
});

describe("scopes", () => {
  test("write_inventory includes reading", () => {
    expect(
      findMissingScopes(["read_products", "write_inventory", "read_locations"]),
    ).toEqual([]);
  });

  test("read_orders is not required", () => {
    expect(REQUIRED_SCOPES).not.toContain(ORDERS_SCOPE);
  });

  test("a read scope does not include writing", () => {
    expect(findMissingScopes(["read_products", "read_inventory"])).toEqual([
      "write_inventory",
      "read_locations",
    ]);
  });
});

test("without values, the app says what is missing", async () => {
  const values = testEnv(
    "postgresql://a:b@localhost:5432/c",
    "http://localhost:3000",
  );
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  const { getShopifyClient } = await import("./index");

  expect(getShopifyClient).toThrow(
    "Missing: SHOPIFY_STORE_DOMAIN, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, SHOPIFY_API_VERSION",
  );
});
