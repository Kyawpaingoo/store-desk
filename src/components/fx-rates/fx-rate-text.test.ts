import { expect, test } from "vitest";
import type { FxRateView } from "@/modules/purchasing/fx-rate";
import {
  formatRate,
  listPairs,
  rateStatus,
  readLocalTime,
} from "./fx-rate-text";

function rate(id: string, effectiveAt: string, pair = "USD THB"): FxRateView {
  const [fromCurrency, toCurrency] = pair.split(" ") as [
    FxRateView["fromCurrency"],
    FxRateView["toCurrency"],
  ];
  return {
    id,
    fromCurrency,
    toCurrency,
    rate: "35.1234",
    effectiveAt,
    enteredBy: "Mia",
  };
}

const old = rate("old", "2026-12-01T00:00:00.000Z");
const inUse = rate("inUse", "2026-12-02T00:00:00.000Z");
const later = rate("later", "2027-01-01T00:00:00.000Z");

test("a rate counts for one direction only", () => {
  const pairs = listPairs([inUse]);

  expect(pairs).toHaveLength(6);
  expect(pairs.filter((pair) => pair.rate !== null)).toEqual([
    { from: "USD", to: "THB", rate: inUse },
  ]);
});

test("a rate is in use, replaced or starts later", () => {
  const statuses = [later, inUse, old].map((entry) =>
    rateStatus(entry, [inUse]),
  );

  expect(statuses).toEqual(["later", "inUse", "replaced"]);
});

test("two rates with the same start: the other one is replaced", () => {
  const sameStart = rate("sameStart", inUse.effectiveAt);
  expect(rateStatus(sameStart, [inUse])).toBe("replaced");
});

test("a rate of a pair without a current rate starts later", () => {
  const other = rate("other", "2027-01-01T00:00:00.000Z", "THB USD");
  expect(rateStatus(other, [inUse])).toBe("later");
});

test("formatRate keeps the rate as it was entered", () => {
  expect(formatRate(inUse)).toBe("1 USD = 35.1234 THB");
});

test("readLocalTime reads the time zone of the browser", () => {
  const local = new Date(2026, 11, 28, 9, 30);

  expect(readLocalTime("2026-12-28T09:30")).toBe(local.toISOString());
  expect(readLocalTime("")).toBeUndefined();
  expect(readLocalTime("soon")).toBe("soon");
});
