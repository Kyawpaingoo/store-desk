import "server-only";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getShopifyClient } from "@/modules/shopify";
import { continueImport, openImport } from "./import";
import type { SyncProgress } from "./sync-progress";

/** More corrections than this suggest that webhooks are being missed. */
const MAX_CORRECTIONS = 20;

export interface DailyAnswer {
  runId: string;
  /** Null when the run has ended. */
  nextRequestInSeconds: number | null;
  /** What somebody should look at. GitHub shows it in public logs, so it names no store data. */
  problems: string[];
}

/** Starts the daily import, or continues it when a run ID is given. */
export async function runDailyCorrection(
  startedRunId?: string,
): Promise<DailyAnswer> {
  const runId = startedRunId ?? (await openImport(null)).run.id;
  const { run, nextRequestInSeconds } = await continueImport(runId);
  return {
    runId,
    nextRequestInSeconds,
    problems:
      nextRequestInSeconds === null
        ? [...importProblems(run), ...(await restoreWebhooks())]
        : [],
  };
}

function importProblems({ status, message, stockCorrected }: SyncProgress) {
  if (status === "failed") return [message ?? "The import failed."];
  return stockCorrected > MAX_CORRECTIONS
    ? [
        `${stockCorrected} stock numbers were wrong and have been corrected. Webhooks may be missing.`,
      ]
    : [];
}

/** Shopify removes a subscription after 8 failed deliveries in a row. */
async function restoreWebhooks() {
  try {
    const restored = await getShopifyClient().createMissingWebhooks(
      new URL("/api/webhooks/shopify", env.BETTER_AUTH_URL).href,
    );
    return restored.length > 0
      ? [`These webhooks were missing and have been registered: ${restored.join(", ")}.`]
      : [];
  } catch (error) {
    logger.error("The webhooks could not be checked", { error });
    return ["The webhooks could not be checked. See the logs in Vercel."];
  }
}
