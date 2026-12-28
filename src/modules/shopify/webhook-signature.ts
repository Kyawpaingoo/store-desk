import "server-only";
import { createHmac } from "node:crypto";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { safeEqual } from "@/lib/safe-equal";
import { shopifyConfigFrom } from "./config";

/** Throws unless the app's client secret signed exactly these bytes. */
export function assertShopifySignature(body: Uint8Array, headers: Headers) {
  const { clientSecret } = shopifyConfigFrom(env);
  const expected = createHmac("sha256", clientSecret)
    .update(body)
    .digest("base64");
  if (!safeEqual(headers.get("X-Shopify-Hmac-Sha256") ?? "", expected)) {
    throw new AppError(401, "INVALID_SIGNATURE", "The signature is not valid.");
  }
}
