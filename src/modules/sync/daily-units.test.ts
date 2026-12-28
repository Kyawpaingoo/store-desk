import { expect, test } from "vitest";
import { addUpSales } from "./daily-units";
import { localDays } from "./sales-window";

const dayOf = localDays("Asia/Bangkok");
const order = (createdAt: string, lines: [string | null, number][], cancelled = false) => ({
  createdAt: new Date(createdAt),
  cancelled,
  lines: lines.map(([variantId, units]) => ({ variantId, units })),
});

test("units are added up per variant and local day", () => {
  expect(
    addUpSales(
      [
        order("2026-12-01T16:59:59Z", [["a", 2], ["a", 1], ["b", 4]]),
        order("2026-12-01T17:00:00Z", [["a", 5]]),
        order("2026-12-01T01:00:00Z", [["a", 10]]),
      ],
      dayOf,
    ),
  ).toEqual([
    { variantId: "a", day: "2026-12-01", units: 13 },
    { variantId: "b", day: "2026-12-01", units: 4 },
    { variantId: "a", day: "2026-12-02", units: 5 },
  ]);
});

test("cancelled orders, refunded lines and custom items do not count", () => {
  expect(
    addUpSales(
      [
        order("2026-12-01T01:00:00Z", [["a", 3]], true),
        order("2026-12-01T01:00:00Z", [["a", 0], [null, 2]]),
      ],
      dayOf,
    ),
  ).toEqual([]);
});
