import { expect, test } from "vitest";
import { formatAmount, formatCount, formatDateTime } from "./format";

test("formatCount groups thousands", () => {
  expect(formatCount(1_000_000)).toBe("1,000,000");
});

test("formatAmount groups thousands and keeps every digit", () => {
  expect(formatAmount("4.35")).toBe("4.35");
  expect(formatAmount("1234.50")).toBe("1,234.50");
  expect(formatAmount("90071992547409931.10")).toBe(
    "90,071,992,547,409,931.10",
  );
  expect(formatAmount("1234.3571428571")).toBe("1,234.3571428571");
});

test("formatDateTime uses the given time zone", () => {
  const iso = "2026-11-30T20:05:00.000Z";

  expect(formatDateTime(iso, "UTC")).toBe("30 Nov 2026, 20:05");
  expect(formatDateTime(iso, "Asia/Yangon")).toBe("01 Dec 2026, 02:35");
});
