import type { ShopOrder } from "@/modules/shopify/shopify-client";

export interface DailyUnits {
  /** Shopify's ID. */
  variantId: string;
  /** Such as "2026-12-01". */
  day: string;
  units: number;
}

/** Adds up what was sold and not refunded, per variant and day. */
export function addUpSales(
  orders: ShopOrder[],
  dayOf: (time: Date) => string,
): DailyUnits[] {
  const totals = new Map<string, DailyUnits>();
  for (const { createdAt, cancelled, lines } of orders) {
    if (cancelled) continue;
    const day = dayOf(createdAt);
    for (const { variantId, units } of lines) {
      if (!variantId || units <= 0) continue;
      const key = `${day} ${variantId}`;
      const total = totals.get(key);
      if (total) total.units += units;
      else totals.set(key, { variantId, day, units });
    }
  }
  return [...totals.values()];
}
