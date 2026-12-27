import "server-only";
import { AppError } from "@/lib/errors";

export interface ShopifyConfig {
  storeDomain: string;
  clientId: string;
  clientSecret: string;
  apiVersion: "2026-10";
}

export interface ShopifyEnv {
  SHOPIFY_STORE_DOMAIN?: string;
  SHOPIFY_CLIENT_ID?: string;
  SHOPIFY_CLIENT_SECRET?: string;
  SHOPIFY_API_VERSION?: "2026-10";
}

export function shopifyConfigFrom(env: ShopifyEnv): ShopifyConfig {
  const {
    SHOPIFY_STORE_DOMAIN: storeDomain,
    SHOPIFY_CLIENT_ID: clientId,
    SHOPIFY_CLIENT_SECRET: clientSecret,
    SHOPIFY_API_VERSION: apiVersion,
  } = env;

  if (storeDomain && clientId && clientSecret && apiVersion) {
    return { storeDomain, clientId, clientSecret, apiVersion };
  }

  const missing = Object.entries({
    SHOPIFY_STORE_DOMAIN: storeDomain,
    SHOPIFY_CLIENT_ID: clientId,
    SHOPIFY_CLIENT_SECRET: clientSecret,
    SHOPIFY_API_VERSION: apiVersion,
  })
    .filter(([, value]) => !value)
    .map(([name]) => name);
  throw new AppError(
    503,
    "SHOPIFY_NOT_CONNECTED",
    `Shopify is not connected. Missing: ${missing.join(", ")}. See docs/guides/shopify-setup.md.`,
  );
}
