import "server-only";
import type { Prisma } from "@/db/generated/client";

export interface StockNumberChange {
  variantId: string;
  locationId: string;
  fromQuantity: number;
  toQuantity: number;
}

interface Source {
  type: "stock_changed" | "stock_reconciled";
  actorType: "user" | "shopify" | "system";
  actorId: string | null;
}

/**
 * Records changes that were found in Shopify and returns how many. Call it after the stock level
 * was written, in the same transaction. Numbers of untracked variants mean nothing.
 */
export async function recordStockChanges(
  tx: Prisma.TransactionClient,
  changes: StockNumberChange[],
  { type, actorType, actorId }: Source,
): Promise<number> {
  if (changes.length === 0) return 0;
  // Shopify can report our own save before its result is stored. The save records that change.
  return tx.$executeRaw`
    INSERT INTO activity_events (
      actor_type, actor_id, type, entity_type, entity_id, data
    )
    SELECT
      ${actorType}::actor_type, ${actorId}::uuid, ${type}::activity_type,
      'variant', v.id,
      jsonb_build_object(
        'locationId', c."locationId",
        'fromQuantity', c."fromQuantity", 'toQuantity', c."toQuantity"
      )
    FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS c(
      "variantId" uuid, "locationId" uuid, "fromQuantity" integer, "toQuantity" integer
    )
    JOIN variants v ON v.id = c."variantId" AND v.tracked
    WHERE NOT EXISTS (
      SELECT 1 FROM stock_batch_lines l JOIN stock_batches b ON b.id = l.batch_id
      WHERE l.variant_id = c."variantId" AND l.location_id = c."locationId"
        AND l.to_quantity = c."toQuantity"
        AND (
          l.status = 'sending'
          OR (l.result_unknown AND b.created_at > now() - interval '1 day')
        )
    )`;
}
