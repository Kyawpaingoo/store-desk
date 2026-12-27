import { expect, test } from "vitest";
import { formatCount, formatDateTime } from "./format";

test("formatCount groups thousands", () => {
  expect(formatCount(1_000_000)).toBe("1,000,000");
});

test("formatDateTime uses the given time zone", () => {
  const iso = "2026-11-30T20:05:00.000Z";

  expect(formatDateTime(iso, "UTC")).toBe("30 Nov 2026, 20:05");
  expect(formatDateTime(iso, "Asia/Yangon")).toBe("01 Dec 2026, 02:35");
});
