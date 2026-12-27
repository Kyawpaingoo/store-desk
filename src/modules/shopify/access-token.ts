import "server-only";
import { z } from "zod";
import { parseJson, post } from "./http";
import type { ShopifyConfig } from "./config";
import { ShopifyError, unreadableResponse } from "./shopify-error";

const REFRESH_EARLY_MS = 10 * 60 * 1000;
const RETRY_REFRESH_MS = 60 * 1000;

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});

const REFUSALS: Record<string, string> = {
  application_cannot_be_found: "The client ID is wrong.",
  app_not_installed: "The app is not installed on this store.",
  shop_not_permitted: "The app and the store are in different organisations.",
};

export interface AccessTokenSource {
  get(): Promise<string>;
  /** Drops the token, unless another caller has already replaced it. */
  discard(token: string): void;
}

export function createAccessTokenSource(
  config: ShopifyConfig,
): AccessTokenSource {
  let cached:
    { token: string; refreshAt: number; expiresAt: number } | undefined;
  let pending: Promise<string> | undefined;

  async function refresh() {
    const requestedAt = Date.now();
    const { access_token, expires_in } = await requestToken(config);
    const expiresAt = requestedAt + expires_in * 1000;
    cached = {
      token: access_token,
      refreshAt: expiresAt - REFRESH_EARLY_MS,
      expiresAt,
    };
    return access_token;
  }

  async function refreshOrKeep() {
    try {
      return await refresh();
    } catch (error) {
      const temporary = error instanceof ShopifyError && error.reason !== null;
      if (!temporary || !cached || Date.now() >= cached.expiresAt) throw error;
      // Without a pause, every request would first wait for the failing refresh.
      cached.refreshAt = Math.min(
        Date.now() + RETRY_REFRESH_MS,
        cached.expiresAt,
      );
      return cached.token;
    }
  }

  return {
    async get() {
      if (cached && Date.now() < cached.refreshAt) return cached.token;
      pending ??= refreshOrKeep().finally(() => {
        pending = undefined;
      });
      return pending;
    },
    discard(token) {
      if (cached?.token === token) cached = undefined;
    },
  };
}

// https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant
async function requestToken(config: ShopifyConfig) {
  const { status, text } = await post(
    `https://${config.storeDomain}/admin/oauth/access_token`,
    {
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }),
    },
  );

  if (status === 429) {
    throw new ShopifyError("THROTTLED", "Shopify is limiting requests.", {
      reason: "throttled",
    });
  }
  if (status >= 500) {
    throw new ShopifyError("SERVER_ERROR", `Shopify answered ${status}.`, {
      reason: "server_error",
    });
  }
  if (status !== 200) throw tokenRefused(status, text);

  const result = tokenSchema.safeParse(parseJson(text));
  if (!result.success) throw unreadableResponse();
  return result.data;
}

function tokenRefused(status: number, text: string) {
  // Shopify answers with a web page, so only a known code is taken from it.
  const known = Object.keys(REFUSALS).find((code) => text.includes(code));
  const detail = known
    ? `${known}: ${REFUSALS[known]}`
    : `status ${status}. Check the store domain, client ID and client secret.`;
  return new ShopifyError(
    "TOKEN_REFUSED",
    `Shopify refused to give an access token: ${detail}`,
  );
}
