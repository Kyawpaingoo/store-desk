import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import { isDatabaseError } from "./database-error";
import { requireManager, type PurchasingUser } from "./manager";
import type { NewSupplierItem, SupplierItemChange } from "./supplier";
import { supplierNotFound } from "./supplier-write";
import { variantNotFound } from "./variant-not-found";

type Transaction = Prisma.TransactionClient;

export async function addSupplierItem(
  user: PurchasingUser,
  supplierId: string,
  { variantId, ...item }: NewSupplierItem,
) {
  requireManager(user);
  try {
    return await prisma.$transaction(async (tx) => {
      const variant = await lockVariant(tx, variantId);
      if (!variant || variant.deletedAt) throw variantNotFound();

      if (item.preferred) await clearPreferred(tx, variantId);
      return tx.supplierItem.create({
        data: { supplierId, variantId, ...toColumns(item) },
        select: { id: true },
      });
    });
  } catch (error) {
    if (isDatabaseError(error, "missingReference")) throw supplierNotFound();
    if (isDatabaseError(error, "uniqueConflict")) {
      const message = "This supplier already has this variant.";
      throw new AppError(409, "SUPPLIER_ITEM_EXISTS", message, {
        variantId: message,
      });
    }
    throw error;
  }
}

export async function updateSupplierItem(
  user: PurchasingUser,
  id: string,
  item: SupplierItemChange,
) {
  requireManager(user);
  try {
    return await prisma.$transaction(async (tx) => {
      if (item.preferred) {
        const { variantId } = await tx.supplierItem.findUniqueOrThrow({
          where: { id },
          select: { variantId: true },
        });
        await lockVariant(tx, variantId);
        await clearPreferred(tx, variantId);
      }
      return tx.supplierItem.update({
        where: { id },
        data: toColumns(item),
        select: { id: true },
      });
    });
  } catch (error) {
    throw itemNotFound(error);
  }
}

export async function removeSupplierItem(user: PurchasingUser, id: string) {
  requireManager(user);
  try {
    await prisma.supplierItem.delete({ where: { id }, select: { id: true } });
  } catch (error) {
    throw itemNotFound(error);
  }
}

/** Two managers who choose a preferred supplier for the same variant go one after the other. */
async function lockVariant(tx: Transaction, id: string) {
  const [variant] = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
    SELECT deleted_at AS "deletedAt" FROM variants
    WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
  return variant;
}

async function clearPreferred(tx: Transaction, variantId: string) {
  await tx.supplierItem.updateMany({
    where: { variantId, preferred: true },
    data: { preferred: false },
  });
}

function toColumns({ unitCost, ...item }: SupplierItemChange) {
  return { ...item, unitCostMinor: unitCost };
}

function itemNotFound(error: unknown) {
  return isDatabaseError(error, "notFound")
    ? new AppError(
        404,
        "SUPPLIER_ITEM_NOT_FOUND",
        "This item is no longer on the supplier's list.",
      )
    : error;
}
