import { describe, expect, test } from "vitest";
import { cleanWidths, COLUMN_WIDTHS, parseWidths } from "./column-widths";

describe("parseWidths", () => {
  test("reads stored widths", () => {
    expect(parseWidths('{"sku":240,"variant":150}')).toEqual({
      sku: 240,
      variant: 150,
    });
  });

  test.each([null, "", "{", "null", "[]", "12", '"sku"'])(
    "%j gives no widths",
    (stored) => {
      expect(parseWidths(stored)).toEqual({});
    },
  );

  test("keeps the valid widths next to invalid ones", () => {
    const stored =
      '{"sku":"240","product":null,"variant":200,"price":100,"available":1e999}';
    expect(parseWidths(stored)).toEqual({ variant: 200 });
  });
});

test("cleanWidths rounds and applies the limits", () => {
  expect(cleanWidths({ sku: -5, product: 99_999, variant: 150.6 })).toEqual({
    sku: COLUMN_WIDTHS.sku.minSize,
    product: COLUMN_WIDTHS.product.maxSize,
    variant: 151,
  });
});
