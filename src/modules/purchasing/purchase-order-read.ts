import "server-only";
import { z } from "zod";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import {
  formatMoney,
  fractionToPercent,
  reorderResultSchema,
} from "@/modules/reorder";
import { convertToOthers, findOrderRates, readSavedRates } from "./order-rates";
import {
  ORDER_MAX_LINES,
  type PurchaseOrderDetails,
  type PurchaseOrderSummary,
} from "./purchase-order";

const LISTED_ORDERS = 50;

/** The leftover cents of the freight go by this order, so a change and the page must share it. */
export const LINE_ORDER = [
  { variant: { sku: "asc" } },
  { id: "asc" },
] satisfies Prisma.PurchaseOrderLineOrderByWithRelationInput[];

const summaryFields = {
  id: true,
  number: true,
  supplier: { select: { name: true } },
  status: true,
  currency: true,
  totalMinor: true,
  createdBy: { select: { name: true } },
  createdAt: true,
  _count: { select: { lines: true } },
} satisfies Prisma.PurchaseOrderSelect;

/** The newest 50. */
export async function listPurchaseOrders(): Promise<PurchaseOrderSummary[]> {
  const orders = await prisma.purchaseOrder.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: LISTED_ORDERS,
    select: summaryFields,
  });
  return orders.map(toSummary);
}

/** Null when the order does not exist. */
export async function getPurchaseOrder(
  id: string,
): Promise<PurchaseOrderDetails | null> {
  if (!z.uuid().safeParse(id).success) return null;

  const order = await prisma.purchaseOrder.findUnique({
    where: { id },
    select: {
      ...summaryFields,
      version: true,
      supplierId: true,
      createdById: true,
      submittedAt: true,
      freightMinor: true,
      dutyRate: true,
      fxSnapshot: true,
      lines: {
        orderBy: LINE_ORDER,
        take: ORDER_MAX_LINES,
        select: {
          id: true,
          quantity: true,
          unitCostMinor: true,
          lineTotalMinor: true,
          freightShareMinor: true,
          dutyMinor: true,
          suggestion: true,
          variant: {
            select: {
              id: true,
              sku: true,
              productTitle: true,
              variantTitle: true,
            },
          },
        },
      },
    },
  });
  if (!order) return null;

  const { version, supplierId, createdById, currency, totalMinor, lines } = order;
  const rates =
    order.status === "draft"
      ? await findOrderRates(prisma, currency)
      : readSavedRates(order.fxSnapshot);
  return {
    ...toSummary(order),
    version,
    supplierId,
    createdById,
    submittedAt: order.submittedAt?.toISOString() ?? null,
    subtotal: formatMoney(sum(lines.map((line) => line.lineTotalMinor))),
    freight: formatMoney(order.freightMinor),
    dutyPercent: fractionToPercent(order.dutyRate.toFixed()),
    duty: formatMoney(sum(lines.map((line) => line.dutyMinor))),
    lines: lines.map(({ id: lineId, variant, quantity, ...line }) => ({
      id: lineId,
      variant,
      quantity,
      unitCost: formatMoney(line.unitCostMinor),
      lineTotal: formatMoney(line.lineTotalMinor),
      freightShare: formatMoney(line.freightShareMinor),
      duty: formatMoney(line.dutyMinor),
      suggestion: readSuggestion(line.suggestion),
    })),
    converted: convertToOthers(totalMinor, currency, rates),
  };
}

function toSummary({
  id,
  number,
  supplier,
  status,
  currency,
  totalMinor,
  createdBy,
  createdAt,
  _count,
}: Prisma.PurchaseOrderGetPayload<{
  select: typeof summaryFields;
}>): PurchaseOrderSummary {
  return {
    id,
    number,
    supplierName: supplier.name,
    status,
    currency,
    total: formatMoney(totalMinor),
    lineCount: _count.lines,
    createdBy: createdBy.name,
    createdAt: createdAt.toISOString(),
  };
}

function readSuggestion(stored: Prisma.JsonValue) {
  const result = reorderResultSchema.parse(stored);
  if (result.status !== "calculated") {
    throw new Error("An order line has no calculation.");
  }
  return result;
}

function sum(values: bigint[]) {
  return values.reduce((total, value) => total + value, BigInt(0));
}
