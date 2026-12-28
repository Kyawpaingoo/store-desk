import "server-only";
import { prisma } from "@/db/client";
import type { Prisma } from "@/db/generated/client";
import type { FxRates, FxRateView } from "./fx-rate";

const HISTORY_SIZE = 50;

type FxRateRecord = Omit<FxRateView, "effectiveAt"> & { effectiveAt: Date };

/** The rate in use now for each pair that has one. */
export async function findCurrentRates(
  db: Prisma.TransactionClient = prisma,
): Promise<FxRateView[]> {
  const rates = await db.$queryRaw<FxRateRecord[]>`
    SELECT DISTINCT ON (r.from_currency, r.to_currency)
      r.id, r.from_currency AS "fromCurrency", r.to_currency AS "toCurrency",
      trim_scale(r.rate)::text AS rate, r.effective_at AS "effectiveAt",
      u.name AS "enteredBy"
    FROM fx_rates r
    JOIN users u ON u.id = r.entered_by
    WHERE r.effective_at <= ${new Date()}
    ORDER BY r.from_currency, r.to_currency,
      r.effective_at DESC, r.created_at DESC, r.id DESC`;
  return rates.map(toView);
}

export async function getFxRates(): Promise<FxRates> {
  const [current, history] = await Promise.all([
    findCurrentRates(),
    prisma.fxRate.findMany({
      orderBy: [{ effectiveAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: HISTORY_SIZE,
      select: {
        id: true,
        fromCurrency: true,
        toCurrency: true,
        rate: true,
        effectiveAt: true,
        enteredBy: { select: { name: true } },
      },
    }),
  ]);
  return {
    current,
    history: history.map(({ rate, enteredBy, ...row }) =>
      // toString writes a very small rate as 1e-8, which the money functions refuse.
      toView({ ...row, rate: rate.toFixed(), enteredBy: enteredBy.name }),
    ),
  };
}

function toView({ effectiveAt, ...rate }: FxRateRecord): FxRateView {
  return { ...rate, effectiveAt: effectiveAt.toISOString() };
}
