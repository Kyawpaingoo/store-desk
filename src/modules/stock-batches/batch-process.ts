import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { recordEvent } from "@/modules/activity/record-event";
import { getShopifyClient } from "@/modules/shopify";
import type { ShopifyClient } from "@/modules/shopify/shopify-client";
import { ShopifyError } from "@/modules/shopify/shopify-error";
import {
  claimLine,
  saveResult,
  type ClaimedLine,
  type LineResult,
} from "./batch-line";
import {
  batchNotFound,
  getBatch,
  requireBatchAccess,
  type BatchUser,
} from "./batch-read";
import { NOT_STOCKED } from "./line-problem";

const LINES_PER_REQUEST = 20;
const PARALLEL_LINES = 4;
// One slow line can still take about two minutes after this, within the 300 seconds of a request.
const CLAIM_FOR_MS = 60_000;

/** Sends the next lines to Shopify. Call it until the batch is completed. */
export async function processBatch(user: BatchUser, id: string) {
  await requireBatchAccess(user, id);
  const shopify = getShopifyClient();
  const stopAt = Date.now() + CLAIM_FOR_MS;
  let remaining = LINES_PER_REQUEST;

  async function sendLines() {
    while (remaining > 0 && Date.now() < stopAt) {
      remaining -= 1;
      const line = await claimLine(id);
      if (!line) return;
      await saveResult(line, await sendLine(shopify, line));
    }
  }

  await Promise.all(Array.from({ length: PARALLEL_LINES }, sendLines));
  await completeBatch(id);
  return getBatch(user, id);
}

/** Puts failed lines back in the queue: one line, or every failed line of the batch. */
export async function retryBatch(user: BatchUser, id: string, lineId?: string) {
  await requireBatchAccess(user, id);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id FROM stock_batches WHERE id = ${id}::uuid FOR UPDATE`;
    // Shopify repeats its first answer to a key, so a refused line needs a new one. After an
    // unknown result only the old key is safe, because the change may have been made.
    const count = await tx.$executeRaw`
      UPDATE stock_batch_lines SET
        status = 'pending', error_code = NULL,
        idempotency_key = CASE
          WHEN result_unknown THEN idempotency_key ELSE gen_random_uuid()
        END
      WHERE batch_id = ${id}::uuid AND status = 'failed'
        AND id = coalesce(${lineId ?? null}::uuid, id)`;
    if (count > 0) {
      await tx.stockBatch.update({
        where: { id },
        data: { status: "processing" },
        select: { id: true },
      });
    }
  });
  return getBatch(user, id);
}

export async function retryLine(user: BatchUser, lineId: string) {
  const line = await prisma.stockBatchLine.findUnique({
    where: { id: lineId },
    select: { batchId: true },
  });
  if (!line) throw batchNotFound();
  return retryBatch(user, line.batchId, lineId);
}

async function completeBatch(id: string) {
  await prisma.$transaction(async (tx) => {
    // A retry locks the same row, so it cannot queue a line between the check and the update.
    await tx.$queryRaw`
      SELECT id FROM stock_batches WHERE id = ${id}::uuid FOR UPDATE`;
    const { count } = await tx.stockBatch.updateMany({
      where: {
        id,
        status: "processing",
        lines: { none: { status: { in: ["pending", "sending"] } } },
      },
      data: { status: "completed" },
    });
    if (count > 0) await reportConflicts(tx, id);
  });
}

/** Once per batch: after a retry it completes again, and its old conflicts can still be there. */
async function reportConflicts(tx: Prisma.TransactionClient, id: string) {
  const type = "batch_finished_with_conflicts";
  const conflicts = await tx.stockBatchLine.count({
    where: { batchId: id, status: "conflict" },
  });
  if (conflicts === 0) return;
  const reported = await tx.activityEvent.count({ where: { entityId: id, type } });
  if (reported > 0) return;

  const { createdById } = await tx.stockBatch.findUniqueOrThrow({
    where: { id },
    select: { createdById: true },
  });
  await recordEvent(
    tx,
    { type, data: { conflicts }, actorId: createdById, entityId: id },
    [createdById],
  );
}

async function sendLine(
  shopify: ShopifyClient,
  line: ClaimedLine,
): Promise<LineResult> {
  if (line.resultUnknown && line.keyExpired) {
    // The old number proves nothing: the change can have been made and sold since.
    return compareWithShopify(shopify, line);
  }

  const sentAt = new Date();
  const result = await shopify.setStock({
    inventoryItemId: line.inventoryItemId,
    locationId: line.shopifyLocationId,
    quantity: line.toQuantity,
    changeFromQuantity: line.fromQuantity,
    idempotencyKey: line.idempotencyKey,
  });
  switch (result.status) {
    case "applied":
      return {
        status: "applied",
        at: appliedAt(line, sentAt, result.changedAt),
      };
    case "stale":
      return compareWithShopify(shopify, line);
    case "rejected":
      return { status: "failed", code: result.code, resultUnknown: false };
    case "not_run":
      return {
        status: "failed",
        code: result.code,
        resultUnknown: line.resultUnknown,
      };
    case "unknown":
      return {
        status: "failed",
        code: result.reason.toUpperCase(),
        resultUnknown: true,
      };
  }
}

/** From when the new number is certain. */
function appliedAt(
  { resultUnknown }: ClaimedLine,
  sentAt: Date,
  changedAt: Date | null,
) {
  // Shopify can repeat its answer to an earlier attempt, and the number can have changed since.
  if (resultUnknown) return changedAt ?? sentAt;
  // Shopify's time for a change can be a few seconds before that of an older reading.
  return changedAt && changedAt > sentAt ? changedAt : sentAt;
}

/** Decides what happened to a line when Shopify no longer holds the number the user saw. */
async function compareWithShopify(
  shopify: ShopifyClient,
  {
    inventoryItemId,
    shopifyLocationId,
    toQuantity,
    resultUnknown,
  }: ClaimedLine,
): Promise<LineResult> {
  const readAt = new Date();
  let level;
  try {
    level = await shopify.readStock({
      inventoryItemId,
      locationId: shopifyLocationId,
    });
  } catch (error) {
    if (!(error instanceof ShopifyError)) throw error;
    return { status: "failed", code: error.code, resultUnknown };
  }
  if (!level) return { status: "failed", code: NOT_STOCKED, resultUnknown };

  // Shopify's own time can be older than the number it returns.
  const updatedAt = level.updatedAt > readAt ? level.updatedAt : readAt;
  if (resultUnknown && level.available === toQuantity) {
    return { status: "applied", at: updatedAt };
  }
  return {
    status: "conflict",
    reading: { available: level.available, updatedAt },
  };
}
