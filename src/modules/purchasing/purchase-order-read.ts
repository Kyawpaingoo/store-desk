import "server-only";
import { z } from "zod";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import {
  formatMoney,
  fractionToPercent,
  reorderResultSchema,
} from "@/modules/reorder";
import type { PurchasingUser } from "./manager";
import { convertToOthers, findOrderRates, readSavedRates } from "./order-rates";
import { allowedActions } from "./order-transitions";
import {
  ORDER_MAX_LINES,
  type OrderLink,
  type PurchaseOrderDetails,
  type PurchaseOrderSummary,
  type PurchaseOrderView,
} from "./purchase-order";
import { sum, toReply } from "./order-parts";

const LISTED_ORDERS = 50;
const SHOWN_DECISIONS = 50;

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

const orderFields = {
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
        select: { id: true, sku: true, productTitle: true, variantTitle: true },
      },
    },
  },
  approvals: {
    orderBy: [{ decidedAt: "desc" }, { id: "desc" }],
    take: SHOWN_DECISIONS,
    select: {
      decision: true,
      decidedBy: { select: { name: true } },
      note: true,
      decidedAt: true,
    },
  },
  supplierLinks: {
    // At most one is not cancelled, and that one comes first.
    orderBy: [
      { revokedAt: { sort: "desc", nulls: "first" } },
      { createdAt: "desc" },
      { id: "desc" },
    ],
    take: 1,
    select: {
      expiresAt: true,
      revokedAt: true,
      respondedAt: true,
      reply: true,
      declineReason: true,
    },
  },
} satisfies Prisma.PurchaseOrderSelect;

type OrderRecord = Prisma.PurchaseOrderGetPayload<{ select: typeof orderFields }>;

/** Null when the order does not exist. */
export async function getPurchaseOrderFor(
  user: PurchasingUser,
  id: string,
): Promise<PurchaseOrderView | null> {
  const order = await findOrder(id);
  if (!order) return null;

  const newestLink = order.supplierLinks.at(0);
  const link = newestLink ? toLink(newestLink) : null;
  return {
    ...(await toDetails(order)),
    actions: allowedActions(
      {
        ...order,
        canOpenLink:
          newestLink !== undefined &&
          newestLink.revokedAt === null &&
          newestLink.expiresAt > new Date(),
      },
      user,
    ),
    decisions: order.approvals.map(
      ({ decision, decidedBy, note, decidedAt }) => ({
        decision,
        by: decidedBy.name,
        note,
        at: decidedAt.toISOString(),
      }),
    ),
    // No link is created after a reply, so the answered one is the newest.
    reply: newestLink ? toReply(newestLink) : null,
    link,
  };
}

async function findOrder(id: string): Promise<OrderRecord | null> {
  if (!z.uuid().safeParse(id).success) return null;
  return prisma.purchaseOrder.findUnique({ where: { id }, select: orderFields });
}

async function toDetails(order: OrderRecord): Promise<PurchaseOrderDetails> {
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
    lines: lines.map(({ id, variant, quantity, ...line }) => ({
      id,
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

function toLink({
  expiresAt,
  revokedAt,
  respondedAt,
}: OrderRecord["supplierLinks"][number]): OrderLink {
  const expired = expiresAt <= new Date();
  return {
    state: revokedAt
      ? "cancelled"
      : respondedAt
        ? "answered"
        : expired
          ? "expired"
          : "active",
    expiresAt: expiresAt.toISOString(),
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
