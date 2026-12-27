import { formatCount } from "@/components/format";

export const MAX_QUANTITY = 1_000_000;
export const QUANTITY_ERROR = `Enter a whole number from 0 to ${formatCount(MAX_QUANTITY)}.`;

const DIGITS = /^\d+$/;
// A comma, a space or an apostrophe between groups of three digits cannot be anything else here.
// One point can: 1.250 is 1,250 in some countries and 1.25 in others, so it needs a second point.
const GROUPED =
  /^[1-9]\d{0,2}(?:([,'’ \u00a0\u202f])\d{3}(?:\1\d{3})*|\.\d{3}(?:\.\d{3})+)$/;

/** Null when the text is not a quantity that can be saved. */
export function parseQuantity(input: string): number | null {
  const text = input.trim();
  if (!DIGITS.test(text) && !GROUPED.test(text)) return null;
  const quantity = Number(text.replace(/\D/g, ""));
  return quantity <= MAX_QUANTITY ? quantity : null;
}
