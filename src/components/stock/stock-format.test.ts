import { describe, expect, test } from "vitest";
import { formatAvailable, formatDateTime, stockStatus } from "./stock-format";

describe("stockStatus", () => {
  test.each([
    [true, 1, "inStock"],
    [true, 0, "outOfStock"],
    [true, -4, "outOfStock"],
    [true, null, "notStocked"],
    [false, 12, "notTracked"],
    [false, null, "notTracked"],
  ])("tracked %s with %s available is %s", (tracked, available, expected) => {
    expect(stockStatus({ tracked, available })).toBe(expected);
  });
});

describe("formatAvailable", () => {
  test.each([
    [true, 1_000_000, "1,000,000"],
    [true, 0, "0"],
    [true, -4, "-4"],
    [true, null, null],
    [false, 12, null],
  ])("tracked %s with %s available gives %s", (tracked, available, expected) => {
    expect(formatAvailable({ tracked, available })).toBe(expected);
  });
});

test("formatDateTime uses the given time zone", () => {
  const iso = "2026-11-30T20:05:00.000Z";

  expect(formatDateTime(iso, "UTC")).toBe("30 Nov 2026, 20:05");
  expect(formatDateTime(iso, "Asia/Yangon")).toBe("01 Dec 2026, 02:35");
});
