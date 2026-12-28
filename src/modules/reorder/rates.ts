import { readDecimalText, type DecimalTextProblem } from "./decimal-text";
import { ExactDecimal, toBigInt } from "./exact-decimal";

export type ParsedPercent =
  | { ok: true; fraction: string }
  | { ok: false; reason: DecimalTextProblem };

// The database keeps the fraction as numeric(7,6), so a percentage has 4 decimals.
const FRACTION_DECIMALS = 6;
const PERCENT_DECIMALS = FRACTION_DECIMALS - 2;
const MAX_PERCENT = 100;

const PLAIN_DECIMAL = /^\d+(\.\d+)?$/;

function readRate(rate: string) {
  if (!PLAIN_DECIMAL.test(rate)) throw new RangeError("A rate must be a plain decimal string.");
  return new ExactDecimal(rate);
}

/** "5" becomes "0.05". */
export function percentToFraction(input: string): ParsedPercent {
  const read = readDecimalText(input, PERCENT_DECIMALS);
  if (!read.ok) return read;

  const percent = new ExactDecimal(read.text);
  if (percent.greaterThan(MAX_PERCENT)) return { ok: false, reason: "too_large" };
  return { ok: true, fraction: percent.dividedBy(100).toFixed() };
}

/** "0.05" becomes "5". */
export function fractionToPercent(fraction: string): string {
  return readRate(fraction).times(100).toFixed();
}

/** Rounds half up to a whole minor unit. Used for duty and for converting a final total. */
export function applyRate(minor: bigint, rate: string): bigint {
  if (minor < BigInt(0)) throw new RangeError("An amount cannot be negative.");
  return toBigInt(
    new ExactDecimal(minor).times(readRate(rate)).toDecimalPlaces(0, ExactDecimal.ROUND_HALF_UP),
  );
}

/** Converts a final total only. Both currencies must have 2 decimals. */
export function convertTotal(totalMinor: bigint, exchangeRate: string): bigint {
  if (readRate(exchangeRate).isZero()) throw new RangeError("An exchange rate must be above 0.");
  return applyRate(totalMinor, exchangeRate);
}
