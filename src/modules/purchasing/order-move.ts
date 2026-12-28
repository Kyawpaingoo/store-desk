import "server-only";
import type { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import type { PurchasingUser } from "./manager";
import {
  findRefusal,
  ORDER_RULES,
  type OrderRefusal,
  type PurchaseOrderAction,
} from "./order-transitions";

type Transaction = Prisma.TransactionClient;

/**
 * Moves the order to its next status, or refuses. Of two requests at the same moment, the second
 * waits here and is then refused. The order stays locked until the commit.
 */
export async function moveOrder(
  tx: Transaction,
  user: PurchasingUser,
  { id, version }: { id: string; version: number },
  action: PurchaseOrderAction,
  data: Prisma.PurchaseOrderUpdateManyMutationInput = {},
) {
  const order = await findOrder(tx, id);
  assertAllowed(action, order, user, version);

  const { count } = await tx.purchaseOrder.updateMany({
    where: { id, version, status: order.status },
    data: { ...data, status: ORDER_RULES[action].to, version: { increment: 1 } },
  });
  if (count === 0) {
    assertAllowed(action, await findOrder(tx, id), user, version);
    throw versionChanged();
  }
  return order;
}

async function findOrder(tx: Transaction, id: string) {
  const order = await tx.purchaseOrder.findUnique({
    where: { id },
    select: { status: true, version: true, createdById: true },
  });
  if (!order) throw orderNotFound();
  return order;
}

function assertAllowed(
  action: PurchaseOrderAction,
  order: Awaited<ReturnType<typeof findOrder>>,
  user: PurchasingUser,
  version: number,
) {
  const refusal = findRefusal(action, order, user);
  if (refusal) throw refused(action, refusal);
  if (order.version !== version) throw versionChanged();
}

function refused(action: PurchaseOrderAction, refusal: OrderRefusal) {
  switch (refusal) {
    case "not_manager":
      return new AppError(
        403,
        "FORBIDDEN",
        "You do not have permission to do this.",
      );
    case "own_order":
      return new AppError(
        403,
        "OWN_ORDER",
        "You created this order, so another manager must decide.",
      );
    case "wrong_status":
      return action === "edit" || action === "submit"
        ? new AppError(
            409,
            "ORDER_NOT_DRAFT",
            "This order is no longer a draft, so it cannot be changed.",
          )
        : statusChanged();
  }
}

export function statusChanged() {
  return new AppError(
    409,
    "ORDER_STATUS_CHANGED",
    "The status of this order does not allow this. Reload to see the latest version.",
  );
}

function versionChanged() {
  return new AppError(
    409,
    "ORDER_VERSION_CHANGED",
    "Someone else changed this order. Reload to see the latest version.",
  );
}

export function orderNotFound() {
  return new AppError(404, "ORDER_NOT_FOUND", "This order does not exist.");
}
