import { z } from "zod";
import { parseMoney, percentToFraction } from "@/modules/reorder";
import {
  readDecimalText,
  type DecimalTextProblem,
} from "@/modules/reorder/decimal-text";

export const NOTE_MAX_LENGTH = 500;
const RATE_DECIMALS = 8;
// The database keeps a rate as numeric(18,8).
const RATE_WHOLE_DIGITS = 10;

export const wholeNumberSchema = (min: number, max: number) => {
  const error = `Enter a whole number from ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}.`;
  return z.int(error).min(min, error).max(max, error);
};

const noteSchema = z
  .string("Enter a text.")
  .trim()
  .max(NOTE_MAX_LENGTH, `Use ${NOTE_MAX_LENGTH} characters or fewer.`)
  // PostgreSQL text cannot hold this character.
  .refine((value) => !value.includes("\0"), "Remove the invalid character.");

export const optionalNoteSchema = noteSchema
  .nullish()
  .transform((note) => note || null);

export const requiredNoteSchema = noteSchema.min(1, "Enter a reason.");

/** Turns text such as "4.35" into minor units. */
export const moneySchema = z.string("Enter an amount.").transform((text, context) => {
  const money = parseMoney(text);
  if (money.ok) return money.minor;
  context.addIssue({ code: "custom", message: MONEY_PROBLEMS[money.reason] });
  return z.NEVER;
});

/** The output is plain decimal text above 0. */
export const rateSchema = z.string("Enter a rate.").transform((text, context) => {
  const rate = readRate(text);
  if (rate.ok) return rate.text;
  context.addIssue({ code: "custom", message: RATE_PROBLEMS[rate.reason] });
  return z.NEVER;
});

/** Turns text such as "5" into the fraction "0.05". */
export const percentSchema = z.string("Enter a percentage.").transform((text, context) => {
  const percent = percentToFraction(text);
  if (percent.ok) return percent.fraction;
  context.addIssue({ code: "custom", message: PERCENT_PROBLEMS[percent.reason] });
  return z.NEVER;
});

const MONEY_PROBLEMS: Record<DecimalTextProblem, string> = {
  empty: "Enter an amount.",
  not_a_number: "Enter an amount such as 1234.50, without a comma.",
  negative: "The amount cannot be negative.",
  too_many_decimals: "Use at most 2 decimals.",
  too_large: "This amount is too large.",
};

const PERCENT_PROBLEMS: Record<DecimalTextProblem, string> = {
  empty: "Enter a percentage.",
  not_a_number: "Enter a percentage such as 7.5, without a comma.",
  negative: "The percentage cannot be negative.",
  too_many_decimals: "Use at most 4 decimals.",
  too_large: "The percentage cannot be above 100.",
};

const RATE_PROBLEMS: Record<DecimalTextProblem | "zero", string> = {
  empty: "Enter a rate.",
  not_a_number: "Enter a rate such as 35.1234, without a comma.",
  negative: "The rate must be above 0.",
  zero: "The rate must be above 0.",
  too_many_decimals: `Use at most ${RATE_DECIMALS} decimals.`,
  too_large: "This rate is too large.",
};

function readRate(input: string) {
  const read = readDecimalText(input, RATE_DECIMALS);
  if (!read.ok) return read;
  if (!/[1-9]/.test(read.text)) return { ok: false, reason: "zero" } as const;

  const text = read.text.replace(/^0+(?=\d)/, "");
  return text.indexOf(".") > RATE_WHOLE_DIGITS
    ? ({ ok: false, reason: "too_large" } as const)
    : ({ ok: true, text } as const);
}
