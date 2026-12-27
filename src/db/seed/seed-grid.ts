import type { PrismaClient } from "../generated/client";
import { generateGridData } from "./grid-data";
import { GRID_DATABASE } from "./target";

export async function seedGrid(prisma: PrismaClient) {
  const [database] = await prisma.$queryRaw<
    [{ name: string }]
  >`SELECT current_database()::text AS name`;
  if (database.name !== GRID_DATABASE) {
    throw new Error(`The grid seed only writes to ${GRID_DATABASE}.`);
  }

  const { locations, variants, stockLevels } = generateGridData();

  // createMany needs over two minutes for this many rows, because it builds a parameter per value.
  await prisma.$transaction(
    async (tx) => {
      await tx.stockBatch.deleteMany();
      await tx.stockLevel.deleteMany();
      await tx.variant.deleteMany();
      await tx.location.deleteMany();
      await tx.location.createMany({ data: locations });
      await tx.$executeRaw`
        INSERT INTO variants (
          id, shopify_variant_id, shopify_inventory_item_id, shopify_product_id,
          sku, product_title, variant_title, tracked, deleted_at
        )
        SELECT
          id, "shopifyVariantId", "shopifyInventoryItemId", "shopifyProductId",
          sku, "productTitle", "variantTitle", tracked, "deletedAt"
        FROM jsonb_to_recordset(${JSON.stringify(variants)}::jsonb) AS row(
          id uuid, "shopifyVariantId" text, "shopifyInventoryItemId" text,
          "shopifyProductId" text, sku text, "productTitle" text,
          "variantTitle" text, tracked boolean, "deletedAt" timestamptz
        )`;
      await tx.$executeRaw`
        INSERT INTO stock_levels (
          variant_id, location_id, available, shopify_updated_at, synced_at
        )
        SELECT
          "variantId", "locationId", available, "shopifyUpdatedAt", "syncedAt"
        FROM jsonb_to_recordset(${JSON.stringify(stockLevels)}::jsonb) AS row(
          "variantId" uuid, "locationId" uuid, available integer,
          "shopifyUpdatedAt" timestamptz, "syncedAt" timestamptz
        )`;
    },
    { timeout: 60_000 },
  );
  // A bulk load leaves the trigram index entries in a pending list, and PostgreSQL ignores the
  // index until a vacuum merges them. https://www.postgresql.org/docs/18/gin.html#GIN-FAST-UPDATE
  await prisma.$executeRaw`VACUUM (ANALYZE) variants, locations, stock_levels`;

  return {
    locations: locations.length,
    variants: variants.length,
    stockLevels: stockLevels.length,
  };
}
