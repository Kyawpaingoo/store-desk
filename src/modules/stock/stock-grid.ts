import "server-only";
import { prisma } from "@/db/client";
import { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import { decodeCursor, encodeCursor, type StockCursor } from "./stock-cursor";
import {
  STOCK_PAGE_SIZE,
  type StockPage,
  type StockQuery,
  type StockSort,
} from "./stock-query";

interface GridRecord {
  variantId: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  tracked: boolean;
  available: number | null;
  syncedAt: Date | null;
}

interface SortColumn {
  column: Prisma.Sql;
  type: Prisma.Sql;
  nullable: boolean;
}

const TEXT = Prisma.sql`text`;

const sortColumns: Record<StockSort, SortColumn> = {
  sku: { column: Prisma.sql`v.sku`, type: TEXT, nullable: false },
  product: { column: Prisma.sql`v.product_title`, type: TEXT, nullable: false },
  variant: { column: Prisma.sql`v.variant_title`, type: TEXT, nullable: false },
  available: {
    // Shopify does not maintain the quantity of an untracked variant, so it has no place in the order.
    column: Prisma.sql`(CASE WHEN v.tracked THEN s.available END)`,
    type: Prisma.sql`int`,
    nullable: true,
  },
  lastSynced: {
    column: Prisma.sql`s.synced_at`,
    type: Prisma.sql`timestamptz`,
    nullable: true,
  },
};

export async function getStockPage(query: StockQuery): Promise<StockPage> {
  const statement = stockPageSql(query, decodeCursor(query));
  const [location, records] = await Promise.all([
    prisma.location.findFirst({
      where: { id: query.location, active: true },
      select: { id: true },
    }),
    prisma.$queryRaw<GridRecord[]>(statement),
  ]);
  if (!location) {
    throw new AppError(
      404,
      "LOCATION_NOT_FOUND",
      "This location does not exist or is no longer active.",
    );
  }

  const rows = records
    .slice(0, STOCK_PAGE_SIZE)
    .map(({ syncedAt, ...row }) => ({
      ...row,
      lastSyncedAt: syncedAt?.toISOString() ?? null,
    }));
  const lastRow = rows.at(-1);
  const hasMore = records.length > STOCK_PAGE_SIZE;

  return {
    rows,
    nextCursor: hasMore && lastRow ? encodeCursor(query, lastRow) : null,
  };
}

function stockPageSql(query: StockQuery, cursor: StockCursor | null) {
  const { search, maxQuantity } = query;
  const conditions = [Prisma.sql`v.deleted_at IS NULL`];

  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(
      Prisma.sql`(v.sku ILIKE ${pattern} OR v.product_title ILIKE ${pattern})`,
    );
  }
  if (maxQuantity !== undefined) {
    // Shopify does not maintain the quantity of an untracked variant, so it is never low stock.
    conditions.push(
      Prisma.sql`v.tracked AND s.available <= ${maxQuantity}::int`,
    );
  }
  if (cursor) conditions.push(afterCursor(query, cursor));

  return Prisma.sql`
    SELECT
      v.id AS "variantId", v.sku, v.product_title AS "productTitle",
      v.variant_title AS "variantTitle", v.tracked, s.available,
      s.synced_at AS "syncedAt"
    FROM variants v
    LEFT JOIN stock_levels s
      ON s.variant_id = v.id AND s.location_id = ${query.location}::uuid
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY ${orderBy(query)}
    LIMIT ${STOCK_PAGE_SIZE + 1}`;
}

function orderBy({ sort, direction }: StockQuery) {
  const { column, nullable } = sortColumns[sort];
  const order = direction === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  // On the other columns, NULLS LAST would stop a descending sort from using the index.
  const nulls = nullable ? Prisma.sql` NULLS LAST` : Prisma.empty;
  return Prisma.sql`${column} ${order}${nulls}, v.id ${order}`;
}

function afterCursor({ sort, direction }: StockQuery, cursor: StockCursor) {
  const { column, type, nullable } = sortColumns[sort];
  const { value, id } = cursor;
  const after = direction === "asc" ? Prisma.sql`>` : Prisma.sql`<`;

  if (value === null) {
    return Prisma.sql`${column} IS NULL AND v.id ${after} ${id}::uuid`;
  }

  const next = Prisma.sql`(${column}, v.id) ${after} (${value}::${type}, ${id}::uuid)`;
  return nullable ? Prisma.sql`(${next} OR ${column} IS NULL)` : next;
}
