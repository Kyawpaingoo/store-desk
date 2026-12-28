import { readDecimalText, type DecimalTextProblem } from "./decimal-text";
import { ExactDecimal, toBigInt } from "./exact-decimal";

export type ParsedMoney =
  | { ok: true; minor: bigint }
  | { ok: false; reason: DecimalTextProblem };

const MONEY_DECIMALS = 2;

/** 10,000,000.00. Keeps the total of a large order inside a PostgreSQL bigint. */
export const MAX_MONEY_MINOR = BigInt(1_000_000_000);

/** USD, GBP and THB all have 2 decimals, so no currency is needed. */
export function parseMoney(input: string): ParsedMoney {
  const read = readDecimalText(input, MONEY_DECIMALS);
  if (!read.ok) return read;

  const minor = toBigInt(new ExactDecimal(read.text).times(100));
  if (minor > MAX_MONEY_MINOR) return { ok: false, reason: "too_large" };
  return { ok: true, minor };
}

/** Plain text such as "1234.50", without a currency or separators. */
export function formatMoney(minor: bigint): string {
  return new ExactDecimal(minor).dividedBy(100).toFixed(MONEY_DECIMALS);
}
