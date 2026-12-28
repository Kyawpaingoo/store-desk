import { formatVariant } from "@/components/stock/stock-format";
import type { VariantLabel } from "@/modules/purchasing/supplier";

/** For example "Cedar Linen Vest, Navy / M". */
export function variantTitle(variant: VariantLabel) {
  return [variant.productTitle, formatVariant(variant)]
    .filter(Boolean)
    .join(", ");
}

/** The shortest text that names the variant in a button or a dialog. */
export function variantName(variant: VariantLabel) {
  return variant.sku || variantTitle(variant);
}
