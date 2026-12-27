import { vi } from "vitest";
import type { ShopifyConfig } from "@/modules/shopify/config";

export const CLIENT_SECRET = "client-secret-value";
export const config: ShopifyConfig = {
  storeDomain: "example.myshopify.com",
  clientId: "client-id-value",
  clientSecret: CLIENT_SECRET,
  apiVersion: "2026-10",
};

type Answer = Response | Error | Promise<Response>;

export function json(body: unknown, init: ResponseInit = {}) {
  return Response.json(body, {
    ...init,
    headers: { "X-Shopify-API-Version": "2026-10", ...init.headers },
  });
}

/** Replaces fetch. Every token request gets a new token, and `answers` are used in order. */
export function stubShopify(
  answers: ((init: RequestInit) => Answer)[],
  token: (count: number) => Answer = (count) =>
    json({ access_token: `token-${count}`, expires_in: 86_399 }),
) {
  const tokenRequests: RequestInit[] = [];
  const calls: { url: string; token: string | null; body: string }[] = [];

  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    let answer: Answer;
    if (url.endsWith("/admin/oauth/access_token")) {
      tokenRequests.push(init);
      answer = token(tokenRequests.length);
    } else {
      calls.push({
        url,
        token: new Headers(init.headers).get("X-Shopify-Access-Token"),
        body: String(init.body),
      });
      const next = answers.shift();
      if (!next) throw new Error("The test sent an unexpected request.");
      answer = next(init);
    }
    if (answer instanceof Error) throw answer;
    return answer;
  });

  return { calls, tokenRequests };
}

export function timeoutError() {
  return new DOMException("The operation timed out.", "TimeoutError");
}
