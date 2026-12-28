export type DecimalTextProblem =
  | "empty"
  | "not_a_number"
  | "negative"
  | "too_many_decimals"
  | "too_large";

export type DecimalText =
  | { ok: true; text: string }
  | { ok: false; reason: DecimalTextProblem };

const DECIMAL = /^(-)?(\d+\.?\d*|\.\d+)$/;

/**
 * Checks a number typed by a user. A comma is refused, because 1,250 and 1,25 mean different
 * things in different countries.
 */
export function readDecimalText(input: string, maxDecimals: number): DecimalText {
  const text = input.trim();
  if (text === "") return { ok: false, reason: "empty" };

  const match = DECIMAL.exec(text);
  if (!match) return { ok: false, reason: "not_a_number" };
  if (match[1]) return { ok: false, reason: "negative" };

  const [whole = "", decimals = ""] = text.split(".");
  if (decimals.length > maxDecimals) return { ok: false, reason: "too_many_decimals" };
  return { ok: true, text: `${whole || "0"}.${decimals || "0"}` };
}
