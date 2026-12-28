import "server-only";
import { prisma } from "@/db/client";
import type { NewFxRate } from "./fx-rate";
import { requireManager, type PurchasingUser } from "./manager";

export function addFxRate(
  user: PurchasingUser,
  { effectiveAt = new Date(), ...rate }: NewFxRate,
) {
  requireManager(user);
  return prisma.fxRate.create({
    data: { ...rate, effectiveAt, enteredById: user.id },
    select: { id: true },
  });
}
