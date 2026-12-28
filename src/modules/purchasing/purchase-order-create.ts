import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import { calculateOrderCosts } from "@/modules/reorder";
import type { PurchasingUser } from "./manager";
import type {
  NewPurchaseOrders,
  NewPurchaseOrdersAnswer,
} from "./purchase-order";
import { findSuggestions, type ReorderSuggestion } from "./reorder-read";

type Transaction = Prisma.TransactionClient;
type NewLine = NewPurchaseOrders["lines"][number];

const NO_FREIGHT = BigInt(0);
const NO_DUTY = "0";

/** Makes one draft per supplier, or none at all. The same request ID gives the same orders. */
export async function createPurchaseOrders(
  user: PurchasingUser,
  { clientRequestId, lines }: NewPurchaseOrders,
): Promise<NewPurchaseOrdersAnswer & { created: boolean }> {
  return prisma.$transaction(async (tx) => {
    // Repeats wait here, and then find the orders of the first request.
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${clientRequestId}, 0))`;
    const existing = await findOrders(tx, user, clientRequestId);
    if (existing.length > 0) return { created: false, orders: existing };

    await insertOrders(tx, user, clientRequestId, lines);
    return {
      created: true,
      orders: await findOrders(tx, user, clientRequestId),
    };
  });
}

async function findOrders(
  tx: Transaction,
  user: PurchasingUser,
  clientRequestId: string,
) {
  const orders = await tx.purchaseOrder.findMany({
    where: { clientRequestId },
    orderBy: [{ supplier: { name: "asc" } }, { id: "asc" }],
    select: {
      id: true,
      number: true,
      createdById: true,
      supplier: { select: { name: true } },
    },
  });
  if (orders.some(({ createdById }) => createdById !== user.id)) {
    throw new AppError(
      409,
      "REQUEST_ID_USED",
      "Another user has already used this request ID.",
    );
  }
  return orders.map(({ id, number, supplier }) => ({
    id,
    number,
    supplierName: supplier.name,
  }));
}

async function insertOrders(
  tx: Transaction,
  user: PurchasingUser,
  clientRequestId: string,
  lines: NewLine[],
) {
  const suggestions = await findSuggestions(
    tx,
    lines.map(({ variantId }) => variantId),
  );
  const byVariant = new Map(suggestions.map((row) => [row.variant.id, row]));
  const bySupplier = Map.groupBy(
    lines.map((line) => toOrderLine(line, byVariant.get(line.variantId))),
    ({ supplier }) => supplier.id,
  );

  const orders = [...bySupplier.values()].map((orderLines) => {
    const { id: supplierId, currency } = orderLines[0].supplier;
    const costs = calculateOrderCosts({
      lines: orderLines,
      freightMinor: NO_FREIGHT,
      dutyRate: NO_DUTY,
    });
    const purchaseOrderId = randomUUID();
    return {
      order: {
        id: purchaseOrderId,
        clientRequestId,
        supplierId,
        currency,
        totalMinor: costs.totalMinor,
        createdById: user.id,
      },
      lines: orderLines.map(
        ({ variantId, quantity, unitCostMinor, suggestion }, index) => ({
          purchaseOrderId,
          variantId,
          quantity,
          unitCostMinor,
          suggestion,
          ...costs.lines[index],
        }),
      ),
    };
  });
  await tx.purchaseOrder.createMany({ data: orders.map(({ order }) => order) });
  await tx.purchaseOrderLine.createMany({
    data: orders.flatMap((order) => order.lines),
  });
}

function toOrderLine(
  { variantId, supplierId, quantity }: NewLine,
  current: ReorderSuggestion | undefined,
) {
  if (
    !current?.supplier ||
    current.supplier.id !== supplierId ||
    current.unitCostMinor === null
  ) {
    throw new AppError(
      409,
      "REORDER_CHANGED",
      "A variant or its preferred supplier has changed. Reload the page and choose again.",
    );
  }
  if (current.calculation.status !== "calculated") {
    throw new AppError(
      409,
      "REORDER_SETUP_NEEDED",
      "A variant has no lead time or carton size yet, so it cannot be ordered.",
    );
  }
  return {
    variantId,
    quantity,
    supplier: current.supplier,
    unitCostMinor: current.unitCostMinor,
    suggestion: current.calculation,
  };
}
