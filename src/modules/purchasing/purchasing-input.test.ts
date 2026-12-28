import { describe, expect, test } from "vitest";
import type { z } from "zod";
import { newFxRateSchema } from "./fx-rate";
import { reorderSettingSchema } from "./reorder-setting";
import { newSupplierSchema, supplierItemChangeSchema } from "./supplier";

const supplier = { name: " Acme ", email: "", currency: "USD", leadTimeDays: null };
const item = { unitCost: "4.35", cartonSize: null, minimumOrder: 0, preferred: false };
const rate = { fromCurrency: "USD", toCurrency: "THB", rate: "35.1234" };

function problems(schema: z.ZodType, input: unknown) {
  return schema.safeParse(input).error?.issues.map(({ path }) => path.join(".")) ?? [];
}

test("a supplier is trimmed, and an empty email is none", () => {
  expect(newSupplierSchema.parse(supplier)).toEqual({ ...supplier, name: "Acme", email: null });
});

test.each([
  [{ name: "  " }, "name"],
  [{ name: "x".repeat(101) }, "name"],
  [{ name: "a\0b" }, "name"],
  [{ email: "nobody" }, "email"],
  [{ currency: "EUR" }, "currency"],
  [{ leadTimeDays: 3651 }, "leadTimeDays"],
  [{ leadTimeDays: 1.5 }, "leadTimeDays"],
])("a supplier with %o is refused", (change, field) => {
  expect(problems(newSupplierSchema, { ...supplier, ...change })).toEqual([field]);
});

test("a unit cost becomes minor units", () => {
  expect(supplierItemChangeSchema.parse(item).unitCost).toBe(BigInt(435));
});

test.each([
  [{ unitCost: 4.35 }, "unitCost"],
  [{ unitCost: "4.355" }, "unitCost"],
  [{ unitCost: "4,35" }, "unitCost"],
  [{ unitCost: "-1" }, "unitCost"],
  [{ unitCost: "10000000.01" }, "unitCost"],
  [{ cartonSize: 0 }, "cartonSize"],
  [{ minimumOrder: 1_000_001 }, "minimumOrder"],
])("an item with %o is refused", (change, field) => {
  expect(problems(supplierItemChangeSchema, { ...item, ...change })).toEqual([field]);
});

test.each([{ safetyStock: 1_000_001, coverDays: 30 }, { safetyStock: 0, coverDays: 3651 }])(
  "the settings %o are refused",
  (setting) => {
    expect(problems(reorderSettingSchema, setting)).toHaveLength(1);
  },
);

describe("an exchange rate", () => {
  test.each([
    ["35.1234", "35.1234"],
    ["0.00000001", "0.00000001"],
    ["0009999999999.5", "9999999999.5"],
    [".5", "0.5"],
  ])("%s is accepted", (text, expected) => {
    expect(newFxRateSchema.parse({ ...rate, rate: text }).rate).toBe(expected);
  });

  test.each(["", "0", "0.00000000", "-1", "1e5", "1,5", "NaN", "0.000000001", "10000000000"])(
    "%o is refused",
    (text) => {
      expect(problems(newFxRateSchema, { ...rate, rate: text })).toEqual(["rate"]);
    },
  );

  test("needs two currencies and a real time", () => {
    expect(problems(newFxRateSchema, { ...rate, toCurrency: "USD" })).toEqual(["toCurrency"]);
    expect(problems(newFxRateSchema, { ...rate, effectiveAt: "tomorrow" })).toEqual(["effectiveAt"]);
  });
});
