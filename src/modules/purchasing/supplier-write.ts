import "server-only";
import { prisma } from "@/db/client";
import type { Currency } from "@/db/generated/enums";
import { AppError } from "@/lib/errors";
import { isDatabaseError } from "./database-error";
import { requireManager, type PurchasingUser } from "./manager";
import type { NewSupplier, SupplierChange } from "./supplier";

export async function createSupplier(user: PurchasingUser, data: NewSupplier) {
  requireManager(user);
  try {
    return await prisma.supplier.create({ data, select: { id: true } });
  } catch (error) {
    throw nameUsed(error);
  }
}

export async function updateSupplier(
  user: PurchasingUser,
  { id, ...data }: SupplierChange,
) {
  requireManager(user);
  try {
    return await prisma.$transaction(async (tx) => {
      // FOR UPDATE also makes a new item wait, because its foreign key locks the supplier. So no
      // item can appear between the count and the change.
      const [supplier] = await tx.$queryRaw<{ currency: Currency }[]>`
        SELECT currency FROM suppliers WHERE id = ${id}::uuid FOR UPDATE`;
      if (!supplier) throw supplierNotFound();

      if (supplier.currency !== data.currency) {
        const items = await tx.supplierItem.count({ where: { supplierId: id } });
        if (items > 0) throw currencyLocked();
      }
      return tx.supplier.update({ where: { id }, data, select: { id: true } });
    });
  } catch (error) {
    throw nameUsed(error);
  }
}

export function supplierNotFound() {
  return new AppError(
    404,
    "SUPPLIER_NOT_FOUND",
    "This supplier does not exist.",
  );
}

function currencyLocked() {
  const message =
    "The unit costs of this supplier's items are in its currency. Remove the items before you change it.";
  return new AppError(409, "SUPPLIER_CURRENCY_LOCKED", message, {
    currency: message,
  });
}

function nameUsed(error: unknown) {
  if (!isDatabaseError(error, "uniqueConflict")) return error;
  const message = "Another supplier already has this name.";
  return new AppError(409, "SUPPLIER_NAME_USED", message, { name: message });
}
