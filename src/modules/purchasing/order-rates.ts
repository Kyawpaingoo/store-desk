import "server-only";
import { z } from "zod";
import type { Prisma } from "@/db/generated/client";
import { convertTotal, formatMoney } from "@/modules/reorder";
import { findCurrentRates } from "./fx-rate-read";
import type { ConvertedTotal } from "./purchase-order";
import { CURRENCIES, type Currency } from "./supplier";

/** The rates saved on an order, by the currency they convert to. */
const orderRatesSchema = z.partialRecord(
  z.enum(CURRENCIES),
  z.object({ rate: z.string(), effectiveAt: z.iso.datetime() }),
);
export type OrderRates = z.output<typeof orderRatesSchema>;

export async function findOrderRates(
  db: Prisma.TransactionClient,
  from: Currency,
): Promise<OrderRates> {
  const rates = await findCurrentRates(db);
  return Object.fromEntries(
    rates
      .filter(({ fromCurrency }) => fromCurrency === from)
      .map(({ toCurrency, rate, effectiveAt }) => [
        toCurrency,
        { rate, effectiveAt },
      ]),
  );
}

export function readSavedRates(snapshot: Prisma.JsonValue): OrderRates {
  return orderRatesSchema.parse(snapshot ?? {});
}

export function convertToOthers(
  totalMinor: bigint,
  from: Currency,
  rates: OrderRates,
): ConvertedTotal[] {
  return CURRENCIES.filter((currency) => currency !== from).map((currency) => {
    const rate = rates[currency]?.rate ?? null;
    return {
      currency,
      amount: rate && formatMoney(convertTotal(totalMinor, rate)),
      rate,
    };
  });
}
