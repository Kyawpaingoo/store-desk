import "server-only";
import type { Prisma } from "@/db/generated/client";

/** Keeps an answered link. The caller has locked the order, so no reply or new link can come in between. */
export async function revokeOpenLink(
  tx: Prisma.TransactionClient,
  purchaseOrderId: string,
) {
  await tx.supplierLink.updateMany({
    where: { purchaseOrderId, revokedAt: null, respondedAt: null },
    data: { revokedAt: new Date() },
  });
}
