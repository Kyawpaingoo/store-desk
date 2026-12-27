import "server-only";
import { ShopifyError } from "./shopify-error";

// A stock write can use the token request, four attempts and the waits between them.
// The total stays under the 2 minutes after which another request may claim the line.
const REQUEST_TIMEOUT_MS = 10_000;

const DOWNLOAD_TIMEOUT_MS = 15_000;

export interface HttpAnswer {
  status: number;
  headers: Headers;
  text: string;
}

export function post(
  url: string,
  init: { headers?: Record<string, string>; body: string | URLSearchParams },
): Promise<HttpAnswer> {
  return request(
    url,
    { ...init, method: "POST" },
    REQUEST_TIMEOUT_MS,
    async (response) => ({
      status: response.status,
      headers: response.headers,
      text: await response.text(),
    }),
  );
}

export function getRange<Result>(
  url: string,
  { from, to }: { from: number; to: number },
  read: (response: Response) => Promise<Result>,
): Promise<Result> {
  return request(
    url,
    {
      headers: {
        Range: `bytes=${from}-${to}`,
        // Byte positions would mean nothing in a compressed answer.
        "Accept-Encoding": "identity",
      },
    },
    DOWNLOAD_TIMEOUT_MS,
    read,
  );
}

async function request<Result>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  read: (response: Response) => Promise<Result>,
): Promise<Result> {
  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      // Following a redirect would send the credentials to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return await read(response);
  } catch (error) {
    if (error instanceof ShopifyError) throw error;
    // The original error is dropped, because fetch can quote a header value or a signed URL.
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
