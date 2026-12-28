import "server-only";
import { prisma } from "@/db/client";
import { requireManager, type PurchasingUser } from "./manager";
import type { ReorderSettingValues } from "./reorder-setting";
import { variantNotFound } from "./variant-not-found";

export async function saveReorderSetting(
  user: PurchasingUser,
  variantId: string,
  values: ReorderSettingValues,
): Promise<ReorderSettingValues> {
  requireManager(user);
  // Shopify can delete a variant between the two statements. The setting then does nothing.
  const variant = await prisma.variant.findUnique({
    where: { id: variantId, deletedAt: null },
    select: { id: true },
  });
  if (!variant) throw variantNotFound();

  return prisma.reorderSetting.upsert({
    where: { variantId },
    create: { variantId, ...values },
    update: values,
    select: { safetyStock: true, coverDays: true },
  });
}
