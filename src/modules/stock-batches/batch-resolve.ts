import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/db/client";
import { AppError } from "@/lib/errors";
import { getShopifyClient } from "@/modules/shopify";
import { assertSavable, insertBatch } from "./batch-create";
import { processBatch } from "./batch-process";
import {
  batchNotFound,
  getBatch,
  requireBatchAccess,
  type BatchUser,
} from "./batch-read";

/** Settles a conflict: null keeps Shopify's number, and another number is saved to Shopify. */
export async function resolveLine(
  user: BatchUser,
  lineId: string,
  quantity: number | null,
) {
  const line = await prisma.stockBatchLine.findUnique({
    where: { id: lineId },
    select: {
      batchId: true,
      variantId: true,
      locationId: true,
      shopifyQuantity: true,
    },
  });
  if (!line) throw batchNotFound();
  const { batchId, variantId, locationId, shopifyQuantity } = line;
  await requireBatchAccess(user, batchId);
  if (shopifyQuantity === null) throw notInConflict();

  // Shopify refuses this line too if its number has changed since the user saw it.
  const change =
    quantity === null || quantity === shopifyQuantity
      ? null
      : {
          variantId,
          locationId,
          fromQuantity: shopifyQuantity,
          toQuantity: quantity,
          resolvesLineId: lineId,
        };
  if (change) {
    // Throws before the choice is saved when Shopify is not set up.
    getShopifyClient();
    await assertSavable([change]);
  }

  const newBatchId = await prisma.$transaction(async (tx) => {
    const { count } = await tx.stockBatchLine.updateMany({
      where: { id: lineId, status: "conflict" },
      data: { status: "resolved" },
    });
    if (count === 0) throw notInConflict();

    await tx.activityEvent.create({
      data: {
        actorType: "user",
        actorId: user.id,
        type: "conflict_resolved",
        entityType: "variant",
        entityId: variantId,
        data: {
          batchId,
          lineId,
          locationId,
          shopifyQuantity,
          toQuantity: change?.toQuantity ?? shopifyQuantity,
        },
      },
      select: { id: true },
    });
    if (!change) return null;
    return insertBatch(tx, user, {
      clientRequestId: randomUUID(),
      note: null,
      lines: [change],
    });
  });

  if (newBatchId) await processBatch(user, newBatchId);
  return getBatch(user, batchId);
}

function notInConflict() {
  return new AppError(
    409,
    "NOT_IN_CONFLICT",
    "This line is not in conflict, or somebody has already resolved it.",
  );
}
