import "server-only";
import { AppError } from "@/lib/errors";
import { calculateOrderCosts, type OrderCostInput } from "@/modules/reorder";

const MAX_BIGINT = BigInt("9223372036854775807");

/** Like calculateOrderCosts, but refuses an order that the database cannot hold. */
export function orderCosts(input: OrderCostInput) {
  const costs = calculateOrderCosts(input);
  if (costs.totalMinor > MAX_BIGINT) {
    throw new AppError(
      409,
      "ORDER_TOO_LARGE",
      "The total of this order is too large. Check the unit costs and quantities.",
    );
  }
  return costs;
}
