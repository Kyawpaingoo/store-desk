import "server-only";
import { prisma } from "@/db/client";
import type { VariantLabel } from "./supplier";

const MAX_RESULTS = 20;

/** Finds text anywhere in the SKU or a title. An empty search gives the first variants. */
export function searchVariants(search: string): Promise<VariantLabel[]> {
  const contains = {
    contains: search.replace(/[\\%_]/g, "\\$&"),
    mode: "insensitive",
  } as const;
  return prisma.variant.findMany({
    where: {
      deletedAt: null,
      OR: [
        { sku: contains },
        { productTitle: contains },
        { variantTitle: contains },
      ],
    },
    orderBy: [{ productTitle: "asc" }, { sku: "asc" }, { id: "asc" }],
    take: MAX_RESULTS,
    select: { id: true, sku: true, productTitle: true, variantTitle: true },
  });
}
