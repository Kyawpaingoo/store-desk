import "server-only";
import { prisma } from "@/db/client";
import type { ActivityEntityType } from "@/db/generated/enums";

/** The purchase orders that these events are about, by ID. */
export async function findEventOrders(
  events: { entityType: ActivityEntityType; entityId: string }[],
) {
  const ids = events
    .filter(({ entityType }) => entityType === "purchase_order")
    .map(({ entityId }) => entityId);
  const orders = await prisma.purchaseOrder.findMany({
    where: { id: { in: ids } },
    select: { id: true, number: true, supplier: { select: { name: true } } },
  });
  return new Map(
    orders.map(({ id, number, supplier }) => [
      id,
      { number, supplierName: supplier.name },
    ]),
  );
}
