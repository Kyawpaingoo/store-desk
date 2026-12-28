import "server-only";
import { prisma } from "@/db/client";
import { env } from "@/lib/env";
import { recordEvent } from "@/modules/activity/record-event";
import { createToken, hashToken } from "./link-token";
import type { PurchasingUser } from "./manager";
import { moveOrder, statusChanged } from "./order-move";
import type { NewOrderLinkAnswer, PurchaseOrderView } from "./purchase-order";
import { readOrder } from "./purchase-order-write";
import { revokeOpenLink } from "./revoke-link";

const LINK_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** Replaces the open link when there is one. The address is returned this once only. */
export async function createSupplierLink(
  user: PurchasingUser,
  id: string,
  version: number,
): Promise<NewOrderLinkAnswer> {
  const token = createToken();
  const tokenHash = hashToken(token);
  if (!tokenHash) throw new Error("A new link could not be created.");
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + LINK_LIFETIME_MS);

  await prisma.$transaction(async (tx) => {
    const { status } = await moveOrder(tx, user, { id, version }, "create_link");
    await revokeOpenLink(tx, id);
    await tx.supplierLink.create({
      data: {
        purchaseOrderId: id,
        tokenHash,
        createdById: user.id,
        createdAt,
        expiresAt,
      },
      select: { id: true },
    });
    if (status !== "sent") {
      await recordEvent(tx, {
        type: "order_sent",
        data: { note: null },
        actorId: user.id,
        entityId: id,
      });
    }
  });

  return {
    // Browsers never send the part after the #, so no server log can hold the token.
    url: new URL(`/supplier#${token}`, env.BETTER_AUTH_URL).href,
    expiresAt: expiresAt.toISOString(),
    order: await readOrder(user, id),
  };
}

/** Also closes an answered link, which can still show the order. The reply stays. */
export async function cancelSupplierLink(
  user: PurchasingUser,
  id: string,
  version: number,
): Promise<PurchaseOrderView> {
  await prisma.$transaction(async (tx) => {
    await moveOrder(tx, user, { id, version }, "cancel_link");
    const now = new Date();
    const { count } = await tx.supplierLink.updateMany({
      where: { purchaseOrderId: id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    if (count === 0) throw statusChanged();
  });
  return readOrder(user, id);
}
