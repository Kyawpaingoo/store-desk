import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { createAccessTokenSource } from "./access-token";
import type { ShopifyConfig } from "./config";
import type { GraphqlDocument } from "./graphql-document";
import { type HttpAnswer, parseJson, post } from "./http";
import { ShopifyError, unreadableResponse } from "./shopify-error";

const MAX_ATTEMPTS = 4;
const MIN_WAIT_MS = 1000;
const MAX_WAIT_MS = 10_000;

// Any other code leaves the outcome of a write unknown.
const REFUSED_CODES = ["ACCESS_DENIED", "SHOP_INACTIVE"];

// Shopify sends this without a code in some answers. The rest of the message is never kept.
// https://shopify.dev/docs/apps/launch/protected-customer-data
const NOT_APPROVED = /^This app is not approved to /;

const envelopeSchema = z.object({
  data: z.unknown().optional(),
  errors: z
    .array(
      z.object({
        message: z.string().optional().catch(undefined),
        extensions: z.object({ code: z.string().optional() }).optional(),
      }),
    )
    .optional(),
  extensions: z
    .object({
      cost: z
        .object({
          requestedQueryCost: z.number(),
          throttleStatus: z.object({
            currentlyAvailable: z.number(),
            restoreRate: z.number().positive(),
          }),
        })
        .optional()
        .catch(undefined),
    })
    .optional()
    .catch(undefined),
});

type Envelope = z.output<typeof envelopeSchema>;

export interface ShopifyOperation<Schema extends z.ZodType> {
  document: GraphqlDocument;
  variables?: Record<string, unknown>;
  schema: Schema;
  /** A write is sent again only when Shopify certainly did not run it. */
  kind: "read" | "write";
}

export interface ShopifyAnswer<Data> {
  data: Data;
  apiVersion: string;
}

export type ShopifyTransport = <Schema extends z.ZodType>(
  operation: ShopifyOperation<Schema>,
) => Promise<ShopifyAnswer<z.output<Schema>>>;

export function createTransport(config: ShopifyConfig): ShopifyTransport {
  const tokens = createAccessTokenSource(config);
  const url = `https://${config.storeDomain}/admin/api/${config.apiVersion}/graphql.json`;
  let reportedVersion: string = config.apiVersion;

  async function send(body: string) {
    const token = await tokens.get();
    const answer = await post(url, {
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token,
      },
      body,
    });
    if (answer.status === 401) tokens.discard(token);
    return answer;
  }

  function servedVersion(headers: Headers) {
    const served = headers.get("X-Shopify-API-Version") ?? "unknown";
    if (served !== config.apiVersion && served !== reportedVersion) {
      logger.warn("Shopify answered with another API version", {
        requested: config.apiVersion,
        served,
      });
    }
    reportedVersion = served;
    return served;
  }

  return async ({ document, variables, schema, kind }) => {
    const body = JSON.stringify({ query: document, variables });

    async function attempt() {
      let answer = await send(body);
      if (answer.status === 401) answer = await send(body);

      const data = schema.safeParse(readData(answer, kind));
      if (!data.success) throw unreadableResponse();
      return { data: data.data, apiVersion: servedVersion(answer.headers) };
    }

    for (let attempts = 1; ; attempts += 1) {
      try {
        return await attempt();
      } catch (error) {
        const canRetry =
          error instanceof ShopifyError &&
          (error.reason === "throttled" ||
            (kind === "read" && error.reason !== null));
        if (!canRetry || attempts === MAX_ATTEMPTS) throw error;

        const backOff = MIN_WAIT_MS * 2 ** (attempts - 1);
        await sleep(
          Math.min(Math.max(backOff, error.retryAfterMs), MAX_WAIT_MS),
        );
      }
    }
  };
}

type Kind = ShopifyOperation<z.ZodType>["kind"];

function readData({ status, headers, text }: HttpAnswer, kind: Kind): unknown {
  if (status === 429) {
    const seconds = Number(headers.get("Retry-After"));
    throw throttled(Number.isFinite(seconds) ? seconds * 1000 : 0);
  }
  if (status === 408 || status >= 500) {
    throw new ShopifyError("SERVER_ERROR", `Shopify answered ${status}.`, {
      reason: "server_error",
    });
  }
  if (status === 401) {
    throw new ShopifyError(
      "UNAUTHORIZED",
      "Shopify refused a new access token.",
    );
  }
  if (status < 200 || status >= 300) {
    throw new ShopifyError(`HTTP_${status}`, `Shopify answered ${status}.`);
  }

  const envelope = envelopeSchema.safeParse(parseJson(text));
  if (!envelope.success) throw unreadableResponse();
  if (envelope.data.errors?.length) throw graphqlError(envelope.data, kind);
  return envelope.data.data;
}

function graphqlError(
  { data, errors = [], extensions }: Envelope,
  kind: Kind,
) {
  const codes = errors.map((error) => error.extensions?.code ?? "no code");
  // An error on a nested field can arrive next to the result of a write that ran.
  const nothingRan = kind === "read" || isEmpty(data);

  if (nothingRan && codes.includes("THROTTLED")) {
    const cost = extensions?.cost;
    const missingPoints = cost
      ? cost.requestedQueryCost - cost.throttleStatus.currentlyAvailable
      : 0;
    return throttled(
      cost ? (missingPoints / cost.throttleStatus.restoreRate) * 1000 : 0,
    );
  }

  if (
    kind === "read" &&
    errors.some(({ message = "" }) => NOT_APPROVED.test(message))
  ) {
    return new ShopifyError(
      "NOT_APPROVED",
      "Shopify has not approved the app for this data.",
    );
  }

  const [code = "no code"] = codes;
  if (nothingRan && codes.every((value) => REFUSED_CODES.includes(value))) {
    return new ShopifyError(code, `Shopify refused the operation: ${code}`);
  }
  return new ShopifyError(
    "SERVER_ERROR",
    `Shopify reported an error: ${code}`,
    { reason: "server_error" },
  );
}

function isEmpty(data: unknown) {
  if (data === undefined || data === null) return true;
  return (
    typeof data === "object" &&
    Object.values(data).every((field) => field === null)
  );
}

function throttled(retryAfterMs: number) {
  return new ShopifyError("THROTTLED", "Shopify is limiting requests.", {
    reason: "throttled",
    retryAfterMs,
  });
}
