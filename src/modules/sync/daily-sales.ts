import "server-only";
import type { Prisma } from "@/db/generated/client";
import { logger } from "@/lib/logger";
import { getShopifyClient } from "@/modules/shopify";
import { ORDER_ACCESS_MESSAGES } from "@/modules/shopify/order-read";
import type { ShopifyClient } from "@/modules/shopify/shopify-client";
import { ShopifyError } from "@/modules/shopify/shopify-error";
import type { DailyAnswer } from "./daily-correction";
import { addUpSales, type DailyUnits } from "./daily-units";
import { localDays, salesWindow } from "./sales-window";
import {
  type Claim,
  ClaimLostError,
  claimRun,
  openRun,
  saveProgress,
  withHeartbeat,
} from "./sync-run";

const OTHER_REQUEST_SECONDS = 15;

const MESSAGES = {
  notAnswering:
    "Shopify did not answer, so the sales could not be read. The earlier figures are still in use.",
  refused:
    "Shopify refused to give the orders. Check the app's client ID, client secret and scopes. The earlier figures are still in use.",
  unexpected:
    "Something went wrong, so the sales were not updated. The earlier figures are still in use. See the logs in Vercel.",
};

/** Reads the sales of the last 28 days again. Running it twice gives the same figures. */
export async function runDailySales(): Promise<DailyAnswer> {
  // Throws when Shopify is not set up, before a run exists.
  const shopify = getShopifyClient();
  const { run } = await openRun("sales", null);
  // A run whose request died can be claimed again once its heartbeat is old.
  const claim = await claimRun("sales", run.id);
  if (!claim) return otherRequestWorks(run.id);

  try {
    await withHeartbeat(claim, () => updateSales(shopify, claim));
    return { runId: run.id, nextRequestInSeconds: null, problems: [] };
  } catch (error) {
    if (error instanceof ClaimLostError) return otherRequestWorks(run.id);

    const message = failureMessage(error);
    logger.error("The sales could not be updated", { runId: run.id, error });
    try {
      await saveProgress(claim, async () => ({
        ...ended("failed"),
        error: message,
      }));
    } catch (lost) {
      if (lost instanceof ClaimLostError) return otherRequestWorks(run.id);
      throw lost;
    }
    return { runId: run.id, nextRequestInSeconds: null, problems: [message] };
  }
}

function otherRequestWorks(runId: string): DailyAnswer {
  return { runId, nextRequestInSeconds: OTHER_REQUEST_SECONDS, problems: [] };
}

async function updateSales(shopify: ShopifyClient, claim: Claim) {
  const { timeZone } = await shopify.getShop();
  const { from, to, lastDay } = salesWindow(new Date(), timeZone);
  const orders = await shopify.readOrders({ from, to });
  const sales = addUpSales(orders, localDays(timeZone));

  const unknownVariants = await saveSales(claim, sales, {
    rowsRead: orders.length,
    // Not a moment but a date: the last day of the window, at midnight in UTC.
    snapshotAt: new Date(lastDay),
  });
  if (unknownVariants > 0) {
    logger.warn("Sales of unknown variants were left out", {
      runId: claim.id,
      unknownVariants,
    });
  }
}

/** Returns how many of the variants StockDesk does not know. */
async function saveSales(
  claim: Claim,
  sales: DailyUnits[],
  run: Prisma.SyncRunUpdateInput,
) {
  let unknownVariants = 0;
  await saveProgress(claim, async (tx) => {
    await tx.dailySale.deleteMany();
    const [saved] = await tx.$queryRaw<[{ rows: number; unknown: number }]>`
      WITH incoming AS (
        SELECT v.id, row.*
        FROM jsonb_to_recordset(${JSON.stringify(sales)}::jsonb)
          AS row("variantId" text, day date, units integer)
        LEFT JOIN variants v ON v.shopify_variant_id = row."variantId"
      ), saved AS (
        INSERT INTO daily_sales (variant_id, sales_date, units)
        SELECT id, day, units FROM incoming WHERE id IS NOT NULL
        RETURNING 1
      )
      SELECT
        (SELECT count(*)::int FROM saved) AS rows,
        (
          SELECT count(DISTINCT "variantId")::int FROM incoming WHERE id IS NULL
        ) AS unknown`;
    unknownVariants = saved.unknown;
    return { ...run, ...ended("succeeded"), rowsChanged: saved.rows };
  });
  return unknownVariants;
}

function ended(status: "succeeded" | "failed") {
  return { status, finishedAt: new Date(), claimId: null };
}

function failureMessage(error: unknown) {
  if (!(error instanceof ShopifyError)) return MESSAGES.unexpected;
  if (Object.hasOwn(ORDER_ACCESS_MESSAGES, error.code)) return error.message;
  return error.reason ? MESSAGES.notAnswering : MESSAGES.refused;
}
