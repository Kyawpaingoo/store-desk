import "server-only";
import type { Prisma } from "@/db/generated/client";
import type {
  ImportedLevel,
  ImportedVariant,
  ShopLocation,
} from "@/modules/shopify/shopify-client";
import type { StockNumberChange } from "@/modules/stock/stock-events";
import { ImportFailure, MESSAGES } from "./import-failure";

type Transaction = Prisma.TransactionClient;

export interface Snapshot {
  /** A row StockDesk wrote after this is newer than the file. */
  requestedAt: Date;
  snapshotAt: Date;
}

/*
 * Each statement counts only rows whose content changed. A row that is the same still gets a new
 * synced_at, which is also how removeMissingRows knows that the file had it.
 */

export async function saveLocations(
  tx: Transaction,
  locations: ShopLocation[],
  { requestedAt }: Snapshot,
) {
  const [{ changed }] = await tx.$queryRaw<[{ changed: number }]>`
    WITH saved AS (
      INSERT INTO locations (shopify_location_id, name, active, synced_at)
      SELECT id, name, active, now()
      FROM jsonb_to_recordset(${JSON.stringify(locations)}::jsonb)
        AS row(id text, name text, active boolean)
      ON CONFLICT (shopify_location_id) DO UPDATE SET
        name = EXCLUDED.name, active = EXCLUDED.active,
        synced_at = EXCLUDED.synced_at
      WHERE (locations.synced_at > ${requestedAt}) IS NOT TRUE
      RETURNING (old.name, old.active) IS DISTINCT FROM (new.name, new.active)
        AS changed
    )
    SELECT count(*) FILTER (WHERE changed)::int AS changed FROM saved`;
  return changed;
}

export async function saveVariants(
  tx: Transaction,
  variants: ImportedVariant[],
  { requestedAt }: Snapshot,
) {
  const [{ changed }] = await tx.$queryRaw<[{ changed: number }]>`
    WITH saved AS (
      INSERT INTO variants (
        shopify_variant_id, shopify_inventory_item_id, shopify_product_id,
        sku, product_title, variant_title, tracked, synced_at
      )
      SELECT
        "variantId", "inventoryItemId", "productId",
        sku, "productTitle", "variantTitle", tracked, now()
      FROM jsonb_to_recordset(${JSON.stringify(variants)}::jsonb) AS row(
        "variantId" text, "inventoryItemId" text, "productId" text, sku text,
        "productTitle" text, "variantTitle" text, tracked boolean
      )
      ON CONFLICT (shopify_variant_id) DO UPDATE SET
        shopify_inventory_item_id = EXCLUDED.shopify_inventory_item_id,
        shopify_product_id = EXCLUDED.shopify_product_id,
        sku = EXCLUDED.sku,
        product_title = EXCLUDED.product_title,
        variant_title = EXCLUDED.variant_title,
        tracked = EXCLUDED.tracked,
        deleted_at = NULL,
        synced_at = EXCLUDED.synced_at
      WHERE (variants.synced_at > ${requestedAt}) IS NOT TRUE
      RETURNING (
        old.shopify_inventory_item_id, old.shopify_product_id, old.sku,
        old.product_title, old.variant_title, old.tracked, old.deleted_at
      ) IS DISTINCT FROM (
        new.shopify_inventory_item_id, new.shopify_product_id, new.sku,
        new.product_title, new.variant_title, new.tracked, new.deleted_at
      ) AS changed
    )
    SELECT count(*) FILTER (WHERE changed)::int AS changed FROM saved`;
  return changed;
}

export async function saveLevels(
  tx: Transaction,
  levels: ImportedLevel[],
  { requestedAt, snapshotAt }: Snapshot,
): Promise<{ changed: number; corrections: StockNumberChange[] }> {
  // Shopify's time for a level can be older than its number. The number was read at the
  // snapshot, so a webhook from before the snapshot must not replace it.
  const [{ known, changed, corrections }] = await tx.$queryRaw<
    [{ known: number; changed: number; corrections: StockNumberChange[] }]
  >`
    WITH incoming AS (
      SELECT
        v.id AS variant_id, l.id AS location_id, row.available,
        greatest(row."updatedAt", ${snapshotAt}) AS shopify_updated_at
      FROM jsonb_to_recordset(${JSON.stringify(levels)}::jsonb) AS row(
        "variantId" text, "locationId" text, available integer,
        "updatedAt" timestamptz
      )
      JOIN variants v
        ON v.shopify_variant_id = row."variantId" AND v.synced_at > ${requestedAt}
      JOIN locations l
        ON l.shopify_location_id = row."locationId" AND l.synced_at > ${requestedAt}
    ), saved AS (
      INSERT INTO stock_levels (
        variant_id, location_id, available, shopify_updated_at, synced_at
      )
      SELECT variant_id, location_id, available, shopify_updated_at, now()
      FROM incoming
      ON CONFLICT (variant_id, location_id) DO UPDATE SET
        available = EXCLUDED.available,
        shopify_updated_at = EXCLUDED.shopify_updated_at,
        synced_at = EXCLUDED.synced_at
      WHERE stock_levels.synced_at <= ${requestedAt}
      RETURNING
        new.variant_id, new.location_id,
        old.available AS from_quantity, new.available AS to_quantity
    )
    SELECT
      (SELECT count(*)::int FROM incoming) AS known,
      (
        SELECT count(*)::int FROM saved
        WHERE from_quantity IS DISTINCT FROM to_quantity
      ) AS changed,
      (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'variantId', variant_id, 'locationId', location_id,
          'fromQuantity', from_quantity, 'toQuantity', to_quantity
        )), '[]') FROM saved
        WHERE from_quantity <> to_quantity
      ) AS corrections`;
  if (known !== levels.length) {
    throw new ImportFailure("UNKNOWN_ROW", MESSAGES.unknownRow);
  }
  return { changed, corrections };
}

/**
 * Only for a file that was read to its end. Every row in the file was written after the request,
 * so an older synced_at means that Shopify no longer has the row. Batch lines point at variants
 * and locations, so those stay in the table.
 */
export async function removeMissingRows(
  tx: Transaction,
  { requestedAt }: Pick<Snapshot, "requestedAt">,
) {
  const variants = await tx.$executeRaw`
    UPDATE variants SET deleted_at = now(), synced_at = now()
    WHERE deleted_at IS NULL AND (synced_at > ${requestedAt}) IS NOT TRUE`;
  const stockLevels = await tx.$executeRaw`
    DELETE FROM stock_levels WHERE synced_at <= ${requestedAt}`;
  const locations = await tx.$executeRaw`
    UPDATE locations SET active = false, synced_at = now()
    WHERE active AND (synced_at > ${requestedAt}) IS NOT TRUE`;
  return { variants, stockLevels, locations };
}
