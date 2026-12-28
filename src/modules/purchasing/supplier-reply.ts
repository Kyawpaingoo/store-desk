import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import { formatMoney } from "@/modules/reorder";
import { recordEvent } from "@/modules/activity/record-event";
import { hashToken } from "./link-token";
import { sum, toReply } from "./order-parts";
import { ORDER_RULES } from "./order-transitions";
import { ORDER_MAX_LINES } from "./purchase-order";
import { LINE_ORDER } from "./purchase-order-read";
import type { SupplierOrderView, SupplierReplyInput } from "./supplier-order";

type Transaction = Prisma.TransactionClient;

/** Changes nothing, because email scanners open links too. */
export async function getSupplierOrder(token: string): Promise<SupplierOrderView> {
  const { purchaseOrder: order, ...link } = await findLink(token);
  const { lines } = order;
  return {
    number: order.number,
    supplierName: order.supplier.name,
    currency: order.currency,
    createdAt: order.createdAt.toISOString(),
    expiresAt: link.expiresAt.toISOString(),
    lines: lines.map(({ id, variant, quantity, unitCostMinor, lineTotalMinor }) => ({
      id,
      variant,
      quantity,
      unitCost: formatMoney(unitCostMinor),
      lineTotal: formatMoney(lineTotalMinor),
    })),
    subtotal: formatMoney(sum(lines.map((line) => line.lineTotalMinor))),
    freight: formatMoney(order.freightMinor),
    duty: formatMoney(sum(lines.map((line) => line.dutyMinor))),
    total: formatMoney(order.totalMinor),
    reply: toReply(link),
  };
}

/** The first reply counts. A later one changes nothing and gets the first as its answer. */
export async function replyToOrder({
  token,
  ...reply
}: SupplierReplyInput): Promise<SupplierOrderView> {
  const link = await findLink(token);
  if (!link.reply) {
    try {
      await prisma.$transaction((tx) =>
        saveReply(
          tx,
          { id: link.id, orderId: link.purchaseOrder.id },
          reply.decision,
          reply.decision === "declined" ? reply.reason : null,
        ),
      );
    } catch (error) {
      // Another reply, a new link or a cancellation came first. Reading again tells which.
      if (!(error instanceof LinkClosedError)) throw error;
    }
  }
  return getSupplierOrder(token);
}

class LinkClosedError extends Error {}

async function saveReply(
  tx: Transaction,
  { id, orderId }: { id: string; orderId: string },
  decision: SupplierReplyInput["decision"],
  reason: string | null,
) {
  const accepted = decision === "accepted";
  const { from, to } = ORDER_RULES[accepted ? "accept" : "decline"];
  // Every change locks the order before its link, so two of them never wait for each other.
  const moved = await tx.purchaseOrder.updateMany({
    where: { id: orderId, status: { in: from } },
    data: { status: to, version: { increment: 1 } },
  });
  if (moved.count === 0) throw new LinkClosedError();

  const now = new Date();
  const answered = await tx.supplierLink.updateMany({
    where: { id, revokedAt: null, respondedAt: null, expiresAt: { gt: now } },
    data: { reply: decision, respondedAt: now, declineReason: reason },
  });
  if (answered.count === 0) throw new LinkClosedError();

  const { createdById, approvals } = await tx.purchaseOrder.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      createdById: true,
      approvals: {
        where: { decision: "approved" },
        orderBy: { orderVersion: "desc" },
        take: 1,
        select: { decidedById: true },
      },
    },
  });
  await recordEvent(
    tx,
    {
      type: accepted ? "order_accepted" : "order_declined",
      data: { note: reason },
      actorId: null,
      entityId: orderId,
    },
    [createdById, ...approvals.map(({ decidedById }) => decidedById)],
  );
}

async function findLink(token: string) {
  const tokenHash = hashToken(token);
  const link =
    tokenHash &&
    (await prisma.supplierLink.findUnique({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        purchaseOrder: { status: { not: "cancelled" } },
      },
      select: {
        id: true,
        expiresAt: true,
        reply: true,
        respondedAt: true,
        declineReason: true,
        purchaseOrder: {
          select: {
            id: true,
            number: true,
            supplier: { select: { name: true } },
            currency: true,
            createdAt: true,
            freightMinor: true,
            totalMinor: true,
            lines: {
              orderBy: LINE_ORDER,
              take: ORDER_MAX_LINES,
              select: {
                id: true,
                quantity: true,
                unitCostMinor: true,
                lineTotalMinor: true,
                dutyMinor: true,
                variant: {
                  select: { sku: true, productTitle: true, variantTitle: true },
                },
              },
            },
          },
        },
      },
    }));
  if (!link) {
    // The same for every reason, so nobody can find out which tokens exist.
    throw new AppError(
      404,
      "LINK_NOT_VALID",
      "This link is not valid. Ask the store for a new one.",
    );
  }
  return link;
}
