import "server-only";
import { z } from "zod";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import { formatMoney } from "@/modules/reorder";
import { DEFAULT_REORDER_SETTING } from "./reorder-setting";
import type { SupplierDetails, SupplierSummary } from "./supplier";

const MAX_SUPPLIERS = 500;
const MAX_ITEMS = 1000;

const summaryFields = {
  id: true,
  name: true,
  email: true,
  currency: true,
  leadTimeDays: true,
  _count: { select: { items: true } },
} satisfies Prisma.SupplierSelect;

export async function listSuppliers(): Promise<SupplierSummary[]> {
  const suppliers = await prisma.supplier.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: MAX_SUPPLIERS,
    select: summaryFields,
  });
  return suppliers.map(toSummary);
}

/** Null when the supplier does not exist. */
export async function getSupplier(id: string): Promise<SupplierDetails | null> {
  if (!z.uuid().safeParse(id).success) return null;

  const supplier = await prisma.supplier.findUnique({
    where: { id },
    select: {
      ...summaryFields,
      items: {
        orderBy: [
          { variant: { productTitle: "asc" } },
          { variant: { sku: "asc" } },
          { id: "asc" },
        ],
        take: MAX_ITEMS,
        select: {
          id: true,
          unitCostMinor: true,
          cartonSize: true,
          minimumOrder: true,
          preferred: true,
          variant: {
            select: {
              id: true,
              sku: true,
              productTitle: true,
              variantTitle: true,
              reorderSetting: { select: { safetyStock: true, coverDays: true } },
            },
          },
        },
      },
    },
  });
  if (!supplier) return null;

  const { items, ...summary } = supplier;
  return {
    ...toSummary(summary),
    items: items.map(
      ({ unitCostMinor, variant: { reorderSetting, ...variant }, ...item }) => ({
        ...item,
        variant,
        unitCost: formatMoney(unitCostMinor),
        ...(reorderSetting ?? DEFAULT_REORDER_SETTING),
      }),
    ),
  };
}

function toSummary({
  _count,
  ...supplier
}: Prisma.SupplierGetPayload<{ select: typeof summaryFields }>): SupplierSummary {
  return { ...supplier, itemCount: _count.items };
}
