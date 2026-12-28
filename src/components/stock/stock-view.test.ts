import { describe, expect, test } from "vitest";
import {
  hasStockFilters,
  readEditedOnly,
  readPage,
  readStockView,
  stockPageParams,
  stockViewParams,
  type StockView,
} from "./stock-view";

const locations = [
  { id: "0d6f0f0e-6a5b-4d0c-8f43-0c9a3a1f0001", name: "City shop" },
  { id: "0d6f0f0e-6a5b-4d0c-8f43-0c9a3a1f0002", name: "Main warehouse" },
];

function read(query: string, from = locations) {
  const params = new URLSearchParams(query);
  return readStockView((name) => params.get(name), from);
}

const defaultView: StockView = {
  location: locations[0].id,
  search: "",
  maxQuantity: undefined,
  sort: "product",
  direction: "asc",
};

describe("readStockView", () => {
  test("an empty address gives the first location and the defaults", () => {
    expect(read("")).toEqual(defaultView);
  });

  test("no locations gives an empty location", () => {
    expect(read("", []).location).toBe("");
  });

  test("an unknown location is kept, so the page can say it is missing", () => {
    expect(read("location=gone").location).toBe("gone");
  });

  test.each([
    "sort=price",
    "direction=up",
    "maxQuantity=1.5",
    "maxQuantity=",
    "maxQuantity=2147483648",
    `search=${"a".repeat(101)}`,
    "search=a%00b",
  ])("%s falls back to the default", (query) => {
    expect(read(query)).toEqual(defaultView);
  });

  test("one invalid value does not affect the others", () => {
    expect(read("sort=price&search=linen&maxQuantity=-2")).toEqual({
      ...defaultView,
      search: "linen",
      maxQuantity: -2,
    });
  });

  test("a repeated parameter uses the first value", () => {
    const params: Record<string, string | string[]> = {
      search: ["linen", "wool"],
    };
    expect(readStockView((name) => params[name], locations).search).toBe(
      "linen",
    );
  });
});

describe("stockViewParams", () => {
  test("only the location is written for the default view", () => {
    expect(stockViewParams(defaultView).toString()).toBe(
      `location=${locations[0].id}`,
    );
  });

  test.each<Partial<StockView>>([
    { location: locations[1].id },
    { search: "50% & more" },
    { maxQuantity: 0 },
    { maxQuantity: -3, sort: "lastSynced", direction: "desc" },
  ])("%o survives a round trip", (change) => {
    const view = { ...defaultView, ...change };
    expect(read(stockViewParams(view).toString())).toEqual(view);
  });
});

test.each<[Partial<StockView>, boolean]>([
  [{}, false],
  [{ sort: "sku", direction: "desc" }, false],
  [{ search: "a" }, true],
  [{ maxQuantity: 0 }, true],
])("hasStockFilters for %o is %s", (change, expected) => {
  expect(hasStockFilters({ ...defaultView, ...change })).toBe(expected);
});

test("only the page address says that the list shows edited rows", () => {
  const params = stockPageParams(defaultView, true);
  expect(readEditedOnly((name) => params.get(name))).toBe(true);
  expect(stockPageParams(defaultView, false).toString()).toBe(
    stockViewParams(defaultView).toString(),
  );
});

test.each([
  [undefined, 1],
  ["1", 1],
  ["12", 12],
  ["0", 1],
  ["-2", 1],
  ["1.5", 1],
  ["x", 1],
])("page=%s in the address is page %i", (value, expected) => {
  expect(readPage(() => value)).toBe(expected);
});

test("the first page is left out of the address", () => {
  expect(stockPageParams(defaultView, false, 1).get("page")).toBeNull();
  expect(stockPageParams(defaultView, false, 3).get("page")).toBe("3");
});
