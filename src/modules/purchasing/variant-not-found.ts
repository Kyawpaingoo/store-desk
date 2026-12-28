import "server-only";
import { AppError } from "@/lib/errors";

export function variantNotFound() {
  return new AppError(
    404,
    "VARIANT_NOT_FOUND",
    "This variant does not exist or was deleted in Shopify.",
  );
}
