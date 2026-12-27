import { describe, expect, test } from "vitest";
import { parseQuantity } from "./quantity";

describe("parseQuantity", () => {
  test.each([
    ["0", 0],
    ["42", 42],
    [" 7 ", 7],
    ["007", 7],
    ["1000000", 1_000_000],
    ["1,250", 1250],
    ["1 250", 1250],
    ["1\u00a0250", 1250],
    ["1\u202f250", 1250],
    ["1'250", 1250],
    ["1,000,000", 1_000_000],
    ["1.000.000", 1_000_000],
  ])("%j is %i", (text, quantity) => {
    expect(parseQuantity(text)).toBe(quantity);
  });

  test.each([
    "",
    " ",
    "-1",
    "+1",
    "1.5",
    "12,50",
    "40.00",
    "1e3",
    "0x10",
    "ten",
    "1000001",
    "1,000,001",
    "1.250",
    "0,125",
    "1,25",
    "12,3456",
    "1,000 000",
    "٣",
    "99999999999999999999",
  ])("%j is refused", (text) => {
    expect(parseQuantity(text)).toBeNull();
  });
});
