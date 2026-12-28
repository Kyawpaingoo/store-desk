import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import type { StockReading } from "@/modules/shopify/shopify-client";

export interface ClaimedLine {
  id: string;
  batchId: string;
  createdById: string;
  variantId: string;
  locationId: string;
  inventoryItemId: string;
  shopifyLocationId: string;
  fromQuantity: number;
  toQuantity: number;
  idempotencyKey: string;
  attempts: number;
  /** An earlier attempt with this key may have changed the number. */
  resultUnknown: boolean;
  /** Shopify may have forgotten the key, so sending it again could make the change twice. */
  keyExpired: boolean;
}

export type LineResult =
  | { status: "applied"; at: Date }
  | { status: "conflict"; reading: StockReading }
  | { status: "failed"; code: string; resultUnknown: boolean };

/** Null when no line is waiting. Two requests never get the same line. */
export async function claimLine(batchId: string): Promise<ClaimedLine | null> {
  // Shopify keeps a key for 24 hours. The batch is never younger than the key.
  const [line] = await prisma.$queryRaw<ClaimedLine[]>`
    WITH next AS (
      SELECT id FROM stock_batch_lines
      WHERE batch_id = ${batchId}::uuid AND (
        status = 'pending'
        OR (status = 'sending' AND claimed_at < now() - interval '2 minutes')
      )
      ORDER BY id LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE stock_batch_lines l SET
      status = 'sending', claimed_at = now(), attempts = l.attempts + 1,
      result_unknown = l.result_unknown OR l.status = 'sending'
    FROM next, stock_batches b, variants v, locations p
    WHERE l.id = next.id AND b.id = l.batch_id
      AND v.id = l.variant_id AND p.id = l.location_id
    RETURNING
      l.id, l.batch_id AS "batchId", b.created_by AS "createdById",
      l.variant_id AS "variantId", l.location_id AS "locationId",
      v.shopify_inventory_item_id AS "inventoryItemId",
      p.shopify_location_id AS "shopifyLocationId",
      l.from_quantity AS "fromQuantity", l.to_quantity AS "toQuantity",
      l.idempotency_key AS "idempotencyKey", l.attempts,
      l.result_unknown AS "resultUnknown",
      b.created_at < now() - interval '23 hours' AS "keyExpired"`;
  return line ?? null;
}

/** Does nothing when another request has claimed the line since. That one saves the result. */
export async function saveResult(line: ClaimedLine, result: LineResult) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.stockBatchLine.updateMany({
      where: { id: line.id, status: "sending", attempts: line.attempts },
      data: { claimedAt: null, ...lineData(result) },
    });
    if (count === 0 || result.status === "failed") return;

    const { fromQuantity, toQuantity } = line;
    const isApplied = result.status === "applied";
    await saveStockLevel(
      tx,
      line,
      isApplied
        ? { available: toQuantity, updatedAt: result.at }
        : result.reading,
    );
    await tx.activityEvent.create({
      data: {
        actorType: "user",
        actorId: line.createdById,
        type: isApplied ? "stock_applied" : "stock_conflict",
        entityType: "variant",
        entityId: line.variantId,
        data: {
          batchId: line.batchId,
          lineId: line.id,
          locationId: line.locationId,
          fromQuantity,
          toQuantity,
          ...(!isApplied && { shopifyQuantity: result.reading.available }),
        },
      },
      select: { id: true },
    });
  });
}

function lineData(
  result: LineResult,
): Prisma.StockBatchLineUpdateManyArgs["data"] {
  switch (result.status) {
    case "applied":
      return { status: "applied", resultUnknown: false };
    case "conflict":
      return {
        status: "conflict",
        resultUnknown: false,
        shopifyQuantity: result.reading.available,
      };
    case "failed":
      return {
        status: "failed",
        errorCode: result.code,
        resultUnknown: result.resultUnknown,
      };
  }
}

async function saveStockLevel(
  tx: Prisma.TransactionClient,
  { variantId, locationId }: ClaimedLine,
  { available, updatedAt }: StockReading,
) {
  // now() is the start of the transaction, and an import must never see synced_at go back.
  await tx.$executeRaw`
    UPDATE stock_levels SET
      available = ${available}, shopify_updated_at = ${updatedAt},
      synced_at = greatest(synced_at, clock_timestamp())
    WHERE variant_id = ${variantId}::uuid AND location_id = ${locationId}::uuid
      AND shopify_updated_at <= ${updatedAt}`;
}
