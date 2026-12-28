import { z } from "zod";
import type { Currency } from "@/db/generated/enums";
import { rateSchema } from "./fields";
import { CURRENCIES } from "./supplier";

export const newFxRateSchema = z
  .strictObject({
    fromCurrency: z.enum(CURRENCIES, "Choose a currency."),
    toCurrency: z.enum(CURRENCIES, "Choose a currency."),
    /** Decimal text such as "35.1234": how much of `toCurrency` one unit buys. */
    rate: rateSchema,
    /** Now when it is left out. */
    effectiveAt: z.iso
      .datetime({ offset: true, error: "Enter a valid date and time." })
      .transform((value) => new Date(value))
      .optional(),
  })
  .refine(({ fromCurrency, toCurrency }) => fromCurrency !== toCurrency, {
    error: "Choose two different currencies.",
    path: ["toCurrency"],
  });

export type NewFxRate = z.output<typeof newFxRateSchema>;
/** What the browser sends. */
export type NewFxRateBody = z.input<typeof newFxRateSchema>;

export interface FxRateView {
  id: string;
  fromCurrency: Currency;
  toCurrency: Currency;
  /** Plain decimal text without trailing zeros. */
  rate: string;
  /** ISO 8601 in UTC. */
  effectiveAt: string;
  enteredBy: string;
}

export interface FxRates {
  /** The rate in use now for each pair that has one. */
  current: FxRateView[];
  /** The newest 50 by effective time. It can hold rates that start in the future. */
  history: FxRateView[];
}
