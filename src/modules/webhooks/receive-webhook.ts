import "server-only";
import { z } from "zod";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { parseInput } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getShopifyClient } from "@/modules/shopify";
import type { ShopProduct } from "@/modules/shopify/shopify-client";
import {
  recordStockChanges,
  type StockNumberChange,
} from "@/modules/stock/stock-events";
import { saveVariants } from "@/modules/sync/import-rows";

type Transaction = Prisma.TransactionClient;

interface Webhook {
  /** Shopify sends the same ID again when it repeats a delivery. */
  id: string;
  topic: string;
}

const levelSchema = z.object({
  inventory_item_id: z.int().positive(),
  location_id: z.int().positive(),
  /** Null when the variant is not tracked. */
  available: z.int32().nullable(),
  updated_at: z.iso.datetime({ offset: true }),
});
type Level = z.output<typeof levelSchema>;
const productSchema = z.object({ id: z.int().positive() });

/** Applies a delivery once. The caller has checked the signature. */
export async function receiveWebhook(webhook: Webhook, payload: unknown) {
  switch (webhook.topic) {
    case "inventory_levels/update":
      return receiveLevel(webhook, parseInput(levelSchema, payload));
    case "products/create":
    case "products/update":
    case "products/delete":
      return receiveProduct(webhook, parseInput(productSchema, payload).id);
    default:
      logger.warn("A webhook has an unknown topic", { topic: webhook.topic });
  }
}

async function receiveLevel(webhook: Webhook, level: Level) {
  if (level.available === null) return;
  const { available, updatedAt, isCurrent } = await newestNumber(
    level,
    level.available,
  );

  await applyOnce(webhook, async (tx) => {
    // A new row has no old number. The row of an unknown variant comes with its product webhook.
    const [saved] = await tx.$queryRaw<
      (Omit<StockNumberChange, "fromQuantity"> & {
        fromQuantity: number | null;
      })[]
    >`
      INSERT INTO stock_levels (
        variant_id, location_id, available, shopify_updated_at, synced_at
      )
      SELECT
        v.id, l.id, ${available}, ${updatedAt}, clock_timestamp()
      FROM variants v, locations l
      WHERE v.shopify_inventory_item_id = ${itemId(level)}
        AND l.shopify_location_id = ${locationId(level)}
        AND v.deleted_at IS NULL
      ON CONFLICT (variant_id, location_id) DO UPDATE SET
        available = EXCLUDED.available,
        shopify_updated_at = EXCLUDED.shopify_updated_at,
        synced_at = greatest(stock_levels.synced_at, clock_timestamp())
      WHERE stock_levels.shopify_updated_at < EXCLUDED.shopify_updated_at
        OR (${isCurrent} AND stock_levels.shopify_updated_at = EXCLUDED.shopify_updated_at)
      RETURNING
        new.variant_id AS "variantId", new.location_id AS "locationId",
        old.available AS "fromQuantity", new.available AS "toQuantity"`;
    if (!saved) {
      logger.info("A stock webhook was older than the stored number, or unknown", {
        webhookId: webhook.id,
        inventoryItemId: level.inventory_item_id,
        updatedAt: level.updated_at,
      });
      return;
    }

    const { fromQuantity } = saved;
    if (fromQuantity === null || fromQuantity === saved.toQuantity) return;
    await recordStockChanges(tx, [{ ...saved, fromQuantity }], {
      type: "stock_changed",
      actorType: "shopify",
      actorId: null,
    });
  });
}

/**
 * The time in a webhook has whole seconds, so within one second it cannot tell which number is
 * newer. Shopify is then asked. The stored time stays, so later webhooks still apply.
 */
async function newestNumber(level: Level, available: number) {
  const updatedAt = new Date(level.updated_at);
  const sent = { available, updatedAt, isCurrent: false };

  const stored = await prisma.stockLevel.findFirst({
    where: {
      variant: { shopifyInventoryItemId: itemId(level) },
      location: { shopifyLocationId: locationId(level) },
    },
    select: { available: true, shopifyUpdatedAt: true },
  });
  if (!stored || stored.available === available) return sent;
  const newerByMs = stored.shopifyUpdatedAt.getTime() - updatedAt.getTime();
  if (newerByMs < 0 || newerByMs >= 1000) return sent;

  const reading = await getShopifyClient().readStock({
    inventoryItemId: itemId(level),
    locationId: locationId(level),
  });
  return reading
    ? {
        available: reading.available,
        updatedAt: stored.shopifyUpdatedAt,
        isCurrent: true,
      }
    : sent;
}

const itemId = ({ inventory_item_id }: Level) =>
  `gid://shopify/InventoryItem/${inventory_item_id}`;
const locationId = ({ location_id }: Level) =>
  `gid://shopify/Location/${location_id}`;

async function receiveProduct(webhook: Webhook, id: number) {
  // Saves the call to Shopify for a repeated delivery. applyOnce makes the real check.
  const receipt = await prisma.webhookReceipt.findUnique({
    where: { webhookId: webhook.id },
  });
  if (receipt) return;

  const productId = `gid://shopify/Product/${id}`;
  // One millisecond back, because a column keeps no more and rows saved below must be later.
  const [{ requestedAt }] = await prisma.$queryRaw<[{ requestedAt: Date }]>`
    SELECT clock_timestamp() - interval '1 millisecond' AS "requestedAt"`;
  const product =
    webhook.topic === "products/delete"
      ? null
      : await getShopifyClient().readProduct(productId);

  await applyOnce(webhook, async (tx) => {
    if (product) {
      await saveVariants(tx, product.variants, {
        requestedAt,
        snapshotAt: requestedAt,
      });
      await addMissingLevels(tx, product.levels);
    }
    // Every variant the product still has was written after the request.
    await tx.$executeRaw`
      UPDATE variants SET deleted_at = now(), synced_at = clock_timestamp()
      WHERE shopify_product_id = ${productId} AND deleted_at IS NULL
        AND (synced_at > ${requestedAt}) IS NOT TRUE`;
  });
}

/**
 * Leaves existing numbers to the stock webhook. Shopify sends a product webhook for a stock change
 * too, and a read at that moment can still return the old number.
 */
async function addMissingLevels(
  tx: Transaction,
  levels: ShopProduct["levels"],
) {
  await tx.$executeRaw`
    INSERT INTO stock_levels (
      variant_id, location_id, available, shopify_updated_at, synced_at
    )
    SELECT v.id, l.id, row.available, row."updatedAt", clock_timestamp()
    FROM jsonb_to_recordset(${JSON.stringify(levels)}::jsonb) AS row(
      "variantId" text, "locationId" text, available integer,
      "updatedAt" timestamptz
    )
    JOIN variants v ON v.shopify_variant_id = row."variantId"
    JOIN locations l ON l.shopify_location_id = row."locationId"
    ON CONFLICT (variant_id, location_id) DO NOTHING`;
}

/** The receipt and the change are saved together, so a delivery that failed can be repeated. */
async function applyOnce(
  { id, topic }: Webhook,
  apply: (tx: Transaction) => Promise<void>,
) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.webhookReceipt.createMany({
      data: { webhookId: id, topic },
      skipDuplicates: true,
    });
    if (count > 0) await apply(tx);
  });
}
