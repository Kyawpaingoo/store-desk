import { Decimal } from "decimal.js";

/** Its own copy, so that nobody else's Decimal settings can change a result here. */
export const ExactDecimal = Decimal.clone({
  defaults: true,
  precision: 100,
  rounding: Decimal.ROUND_HALF_UP,
});

export function toBigInt(value: Decimal): bigint {
  return BigInt(value.toFixed(0));
}
