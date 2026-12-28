import "server-only";
import { prisma } from "@/db/client";
import { Prisma } from "@/db/generated/client";
import { recordEvent } from "@/modules/activity/record-event";
import type { PurchasingUser } from "./manager";
import { moveOrder } from "./order-move";
import type { PurchaseOrderAction, PurchaseOrderView } from "./purchase-order";
import { readOrder } from "./purchase-order-write";
import { revokeOpenLink } from "./revoke-link";

export const DECISION_ACTIONS = ["approve", "reject", "receive", "cancel"] as const;

type DecisionAction = Extract<
  PurchaseOrderAction,
  (typeof DECISION_ACTIONS)[number]
>;

interface Decision {
  version: number;
  /** Required for a rejection. The database refuses one without it. */
  note: string | null;
}

const EVENTS = {
  approve: "order_approved",
  reject: "order_rejected",
  receive: "order_received",
  cancel: "order_cancelled",
} as const;

export async function decidePurchaseOrder(
  user: PurchasingUser,
  id: string,
  action: DecisionAction,
  { version, note }: Decision,
): Promise<PurchaseOrderView> {
  await prisma.$transaction(async (tx) => {
    const { createdById } = await moveOrder(
      tx,
      user,
      { id, version },
      action,
      action === "reject"
        ? { submittedAt: null, fxSnapshot: Prisma.DbNull }
        : {},
    );

    const isDecision = action === "approve" || action === "reject";
    if (isDecision) {
      await tx.approval.create({
        data: {
          purchaseOrderId: id,
          orderVersion: version,
          decision: action === "approve" ? "approved" : "rejected",
          decidedById: user.id,
          note,
        },
        select: { id: true },
      });
    }
    if (action === "cancel") await revokeOpenLink(tx, id);
    await recordEvent(
      tx,
      { type: EVENTS[action], data: { note }, actorId: user.id, entityId: id },
      isDecision ? [createdById] : [],
    );
  });
  return readOrder(user, id);
}
