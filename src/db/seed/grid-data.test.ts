import { expect, test } from "vitest";
import { generateGridData } from "./grid-data";

const { locations, variants, stockLevels } = generateGridData();

function count<T>(rows: T[], matches: (row: T) => boolean) {
  return rows.filter(matches).length;
}

test("the same call gives the same data", () => {
  expect(generateGridData()).toEqual({ locations, variants, stockLevels });
});

test("there are 10,000 variants with a stock level in each of 2 locations", () => {
  expect(locations).toHaveLength(2);
  expect(variants).toHaveLength(10_000);
  expect(stockLevels).toHaveLength(20_000);
  expect(new Set(variants.map((variant) => variant.id)).size).toBe(10_000);
});

test("the data covers every case the grid has to show", () => {
  const skus = variants.map((variant) => variant.sku).filter(Boolean);

  expect(new Set(skus).size).toBeLessThan(skus.length);
  expect(count(variants, (variant) => variant.sku === "")).toBeGreaterThan(0);
  expect(count(variants, (variant) => !variant.tracked)).toBeGreaterThan(0);
  expect(count(variants, (variant) => variant.deletedAt !== null)).toBe(25);
  expect(count(stockLevels, (level) => level.available < 0)).toBeGreaterThan(0);
  expect(count(stockLevels, (level) => level.available === 0)).toBeGreaterThan(0);
  expect(
    count(stockLevels, (level) => level.available > 0 && level.available <= 5),
  ).toBeGreaterThan(0);
});
