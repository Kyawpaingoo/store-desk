import { describe, expect, test } from "vitest";
import { readImportRows } from "./import-rows";

const id = (type: string, number: number) => `gid://shopify/${type}/${number}`;

const variantLine = (number: number, change = {}) =>
  JSON.stringify({
    id: id("ProductVariant", number),
    sku: `SKU-${number}`,
    title: "S / Black",
    product: { id: id("Product", 1), title: "Tee" },
    inventoryItem: { id: id("InventoryItem", number), tracked: true },
    ...change,
  });
const levelLine = (variant: number, location = 1, quantity = 5) =>
  JSON.stringify({
    id: `${id("InventoryLevel", location)}?inventory_item_id=${variant}`,
    updatedAt: "2026-12-27T12:47:25Z",
    location: { id: id("Location", location) },
    quantities: [{ quantity }],
    __parentId: id("ProductVariant", variant),
  });

const readAll = (text: string) => {
  const bytes = Buffer.from(text);
  return readImportRows(bytes, { position: 0, fileSize: bytes.length });
};

test("a variant and its stock levels are read", () => {
  const text = `${variantLine(1, { sku: null })}\n${levelLine(1, 2, -3)}\n`;

  expect(readAll(text)).toEqual({
    status: "read",
    variants: [
      {
        variantId: id("ProductVariant", 1),
        inventoryItemId: id("InventoryItem", 1),
        productId: id("Product", 1),
        sku: "",
        productTitle: "Tee",
        variantTitle: "S / Black",
        tracked: true,
      },
    ],
    levels: [
      {
        variantId: id("ProductVariant", 1),
        locationId: id("Location", 2),
        available: -3,
        updatedAt: new Date("2026-12-27T12:47:25Z"),
      },
    ],
    position: text.length,
    fileSize: text.length,
    done: true,
  });
});

test("every location of a variant is kept", () => {
  const levels = Array.from({ length: 300 }, (_, index) => levelLine(1, index + 1));
  expect(readAll([variantLine(1), ...levels].join("\n")).levels).toHaveLength(300);
});

test("a level does not have to follow its variant directly", () => {
  const text = [variantLine(1), variantLine(2), levelLine(1), levelLine(2)];
  expect(readAll(text.join("\n")).levels).toHaveLength(2);
});

test("a level before its variant is refused", () => {
  expect(() => readAll(`${levelLine(1)}\n${variantLine(1)}\n`)).toThrow(
    "A stock level came before its variant.",
  );
});

test("blank lines, Windows line ends and a missing last line end are accepted", () => {
  const text = `\n${variantLine(1)}\r\n\n  \n${levelLine(1)}`;
  expect(readAll(text)).toMatchObject({
    variants: [{ sku: "SKU-1" }],
    levels: [{ available: 5 }],
    done: true,
  });
});

describe("a damaged file is refused", () => {
  test.each([
    ["a last line that is cut off", `${variantLine(1)}\n${levelLine(1).slice(0, 40)}`],
    ["a line that is not JSON", `${variantLine(1)}\nnope\n`],
    ["another kind of row", `${variantLine(1)}\n{"id":"gid://shopify/Product/1"}\n`],
  ])("%s", (_name, text) => {
    const position = variantLine(1).length + 1;
    expect(() => readAll(text)).toThrow(`The line at byte ${position} of`);
  });

  test("bytes that are not UTF-8", () => {
    const bytes = Buffer.from(variantLine(1, { sku: "~" }));
    bytes[bytes.indexOf("~")] = 0xff;
    expect(() =>
      readImportRows(bytes, { position: 0, fileSize: bytes.length }),
    ).toThrow("The line at byte 0");
  });

  test("a line longer than the chunk", () => {
    expect(() =>
      readImportRows(Buffer.from(variantLine(1)), { position: 0, fileSize: 9999 }),
    ).toThrow("The line at byte 0");
  });
});

test("an unfinished line is left for the next chunk", () => {
  const first = `${variantLine(1)}\n`;
  const bytes = Buffer.from(`${first}${levelLine(1).slice(0, 30)}`);
  expect(readImportRows(bytes, { position: 0, fileSize: 9999 })).toMatchObject({
    levels: [],
    position: first.length,
    done: false,
  });
});
