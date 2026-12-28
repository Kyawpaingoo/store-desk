import { randomInt } from "node:crypto";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";

const shopifyNumber = () => randomInt(1, 2 ** 47);

export function createVariant(
  data: Partial<Prisma.VariantUncheckedCreateInput> = {},
) {
  return prisma.variant.create({
    data: {
      shopifyVariantId: `gid://shopify/ProductVariant/${shopifyNumber()}`,
      shopifyInventoryItemId: `gid://shopify/InventoryItem/${shopifyNumber()}`,
      shopifyProductId: `gid://shopify/Product/${shopifyNumber()}`,
      sku: "SKU-1",
      productTitle: "Shirt",
      variantTitle: "Navy / M",
      tracked: true,
      ...data,
    },
  });
}
