import "server-only";
import { ShopifyError } from "./shopify-error";

// A stock write can use the token request, four attempts and the waits between them.
// The total stays under the 2 minutes after which another request may claim the line.
const REQUEST_TIMEOUT_MS = 10_000;

export interface HttpAnswer {
  status: number;
  headers: Headers;
  text: string;
}

export async function post(
  url: string,
  init: { headers?: Record<string, string>; body: string | URLSearchParams },
): Promise<HttpAnswer> {
  try {
    const response = await fetch(url, {
      ...init,
      method: "POST",
      cache: "no-store",
      // Following a redirect would send the credentials to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return {
      status: response.status,
      headers: response.headers,
      text: await response.text(),
    };
  } catch (error) {
    // The original error is dropped, because fetch can quote a header value in its message.
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ShopifyError("TIMEOUT", "Shopify did not answer in time.", {
        reason: "timeout",
      });
    }
    throw new ShopifyError("NETWORK", "Shopify could not be reached.", {
      reason: "network",
    });
  }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
