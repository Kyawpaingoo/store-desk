import type { UnknownReason } from "./shopify-client";

interface ShopifyErrorOptions {
  reason?: UnknownReason;
  retryAfterMs?: number;
}

/** The message is safe to log. It never holds a response body, a header or a credential. */
export class ShopifyError extends Error {
  /** Why the outcome is unknown. Null when Shopify definitely refused the request. */
  readonly reason: UnknownReason | null;
  readonly retryAfterMs: number;

  constructor(
    readonly code: string,
    message: string,
    { reason, retryAfterMs = 0 }: ShopifyErrorOptions = {},
  ) {
    super(message);
    this.name = "ShopifyError";
    this.reason = reason ?? null;
    this.retryAfterMs = retryAfterMs;
  }
}

export function unreadableResponse() {
  return new ShopifyError(
    "UNREADABLE_RESPONSE",
    "Shopify sent a response StockDesk could not read.",
    { reason: "unreadable_response" },
  );
}
