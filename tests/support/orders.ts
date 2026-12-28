import { randomUUID } from "node:crypto";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { calculateReorder } from "@/modules/reorder";
import { createVariant } from "./variants";

/** A draft of 120 units at USD 4.35. The variant has no stock and sold 84 units in 28 days. */
export async function createDraft(createdById: string) {
  const supplier = await prisma.supplier.create({
    data: { name: `Supplier ${randomUUID()}`, currency: "USD", leadTimeDays: 14 },
  });
  const variant = await createVariant({ sku: `ORDER-${randomUUID()}` });
  await prisma.supplierItem.create({
    data: {
      supplierId: supplier.id,
      variantId: variant.id,
      unitCostMinor: 435,
      cartonSize: 24,
      minimumOrder: 100,
      preferred: true,
    },
  });
  await prisma.dailySale.create({
    data: { variantId: variant.id, salesDate: new Date("2026-12-01"), units: 84 },
  });
  const suggestion = calculateReorder({
    unitsSold28Days: 84,
    safetyStock: 0,
    coverDays: 30,
    available: 0,
    onOrder: 0,
    hasSupplier: true,
    leadTimeDays: 14,
    cartonSize: 24,
    minimumOrder: 100,
  }) satisfies Prisma.InputJsonValue;
  const order = await prisma.purchaseOrder.create({
    data: {
      clientRequestId: randomUUID(),
      supplierId: supplier.id,
      currency: "USD",
      totalMinor: 52200,
      createdById,
      lines: {
        create: {
          variantId: variant.id,
          quantity: 120,
          unitCostMinor: 435,
          lineTotalMinor: 52200,
          suggestion,
        },
      },
    },
  });
  return { id: order.id, number: order.number, supplier, variant };
}

export function eventsOf(entityId: string) {
  return prisma.activityEvent.findMany({
    where: { entityId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { notifications: { select: { userId: true } } },
  });
}

/** Waits until this many statements stand in line for a lock. */
export async function waitForBlocked(count: number, query: string) {
  for (let tries = 0; tries < 200; tries += 1) {
    const [{ blocked }] = await prisma.$queryRaw<[{ blocked: number }]>`
      SELECT count(*)::int AS blocked FROM pg_stat_activity
      WHERE wait_event_type = 'Lock' AND query LIKE ${`%${query}%`}
        AND pid <> pg_backend_pid()`;
    if (blocked >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("The statements were never blocked.");
}
