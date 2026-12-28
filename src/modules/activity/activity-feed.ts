import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import type { ActorType } from "@/db/generated/enums";
import {
  activityDetailsSchema,
  type ActivityPage,
  type ActivityQuery,
} from "./activity";
import { findEventOrders } from "./event-orders";

const PAGE_SIZE = 50;
const MAX_PEOPLE = 200;
const MAX_SKU_MATCHES = 1000;

const SOURCES: Record<ActorType, string> = {
  user: "Unknown user",
  shopify: "Shopify",
  system: "Scheduled job",
  supplier: "Supplier",
};

/** The newest events first. */
export async function getActivityPage(
  query: ActivityQuery,
  pageSize = PAGE_SIZE,
): Promise<ActivityPage> {
  const events = await prisma.activityEvent.findMany({
    where: await activityFilter(query),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
    select: {
      id: true,
      createdAt: true,
      actorType: true,
      actor: { select: { name: true } },
      type: true,
      entityType: true,
      entityId: true,
      data: true,
    },
  });

  const shown = events.slice(0, pageSize).map((event) => ({
    ...event,
    details: activityDetailsSchema.parse({ type: event.type, data: event.data }),
  }));
  const [variants, locations, orders] = await Promise.all([
    findVariants(
      shown
        .filter(({ entityType }) => entityType === "variant")
        .map(({ entityId }) => entityId),
    ),
    findLocationNames(
      shown.flatMap(({ details: { data } }) =>
        "locationId" in data ? [data.locationId] : [],
      ),
    ),
    findEventOrders(shown),
  ]);

  const last = shown.at(-1);
  return {
    entries: shown.map(
      ({ id, createdAt, actorType, actor, entityType, entityId, details }) => {
        const { data } = details;
        const order = orders.get(entityId);
        const savedIn = "batchId" in data ? data.batchId : null;
        return {
          id,
          createdAt: createdAt.toISOString(),
          who:
            actor?.name ??
            (actorType === "supplier" ? order?.supplierName : undefined) ??
            SOURCES[actorType],
          details,
          variant: variants.get(entityId) ?? null,
          locationName:
            "locationId" in data
              ? (locations.get(data.locationId) ?? null)
              : null,
          batchId: entityType === "stock_batch" ? entityId : savedIn,
          order: order ? { id: entityId, number: order.number } : null,
        };
      },
    ),
    nextCursor:
      last && events.length > pageSize
        ? `${last.createdAt.toISOString()}_${last.id}`
        : null,
  };
}

/** Everybody with an account, for the filter. */
export function listPeople() {
  return prisma.user.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: MAX_PEOPLE,
    select: { id: true, name: true },
  });
}

async function activityFilter({
  by,
  type,
  sku,
  before,
}: ActivityQuery): Promise<Prisma.ActivityEventWhereInput> {
  return {
    type,
    ...(by === "shopify" || by === "system" || by === "supplier"
      ? { actorType: by }
      : { actorId: by }),
    ...(sku && { entityId: { in: await findVariantIds(sku) } }),
    ...(before && {
      OR: [
        { createdAt: { lt: before.createdAt } },
        { createdAt: before.createdAt, id: { lt: before.id } },
      ],
    }),
  };
}

async function findVariantIds(sku: string) {
  const variants = await prisma.variant.findMany({
    where: {
      sku: { contains: sku.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" },
    },
    orderBy: { id: "asc" },
    take: MAX_SKU_MATCHES,
    select: { id: true },
  });
  return variants.map(({ id }) => id);
}

async function findVariants(ids: string[]) {
  const variants = await prisma.variant.findMany({
    where: { id: { in: ids } },
    select: { id: true, sku: true, productTitle: true, variantTitle: true },
  });
  return new Map(variants.map(({ id, ...variant }) => [id, variant]));
}

async function findLocationNames(ids: string[]) {
  const locations = await prisma.location.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  return new Map(locations.map(({ id, name }) => [id, name]));
}
