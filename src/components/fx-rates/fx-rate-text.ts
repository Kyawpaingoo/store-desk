import {
  CURRENCIES,
  type Currency,
} from "@/modules/purchasing/supplier";
import type { FxRates, FxRateView } from "@/modules/purchasing/fx-rate";

interface CurrencyPair {
  from: Currency;
  to: Currency;
  rate: FxRateView | null;
}

/** Every pair in both directions, because a rate is never turned around. */
export function listPairs(current: FxRateView[]): CurrencyPair[] {
  return CURRENCIES.flatMap((from) =>
    CURRENCIES.filter((to) => to !== from).map((to) => ({
      from,
      to,
      rate: findPair(current, from, to) ?? null,
    })),
  );
}

export type RateStatus = "inUse" | "later" | "replaced";

export function rateStatus(
  rate: FxRateView,
  current: FxRates["current"],
): RateStatus {
  const inUse = findPair(current, rate.fromCurrency, rate.toCurrency);
  if (inUse?.id === rate.id) return "inUse";
  // The rate in use is the newest one that has started, so a newer one has not.
  return !inUse || rate.effectiveAt > inUse.effectiveAt ? "later" : "replaced";
}

function findPair(rates: FxRateView[], from: Currency, to: Currency) {
  return rates.find(
    ({ fromCurrency, toCurrency }) =>
      fromCurrency === from && toCurrency === to,
  );
}

/** For example "1 USD = 35.1234 THB". */
export function formatRate({ fromCurrency, toCurrency, rate }: FxRateView) {
  return `1 ${fromCurrency} = ${rate} ${toCurrency}`;
}

/**
 * Reads what a date and time input holds, in the time zone of the browser. Undefined when it is
 * empty. Text that is not a time is returned as it is, so that the schema refuses it.
 */
export function readLocalTime(text: string) {
  if (text === "") return undefined;
  const time = new Date(text);
  return Number.isNaN(time.getTime()) ? text : time.toISOString();
}
