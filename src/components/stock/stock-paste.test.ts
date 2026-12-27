import { describe, expect, test } from "vitest";
import {
  describePaste,
  planPaste,
  readPastedColumn,
  type PastePlan,
} from "./stock-paste";
import type { ListedRow } from "./stock-row";

const row = (
  variantId: string,
  change: Partial<ListedRow> = {},
): ListedRow => ({
  variantId,
  sku: variantId,
  productTitle: "Shirt",
  variantTitle: "M",
  tracked: true,
  available: 10,
  lastSyncedAt: null,
  ...change,
});

describe("readPastedColumn", () => {
  test.each([
    ["1\n2\n3", ["1", "2", "3"]],
    ["1\r\n2\r\n", ["1", "2"]],
    ["1\r2", ["1", "2"]],
    ["1\n\n3\n", ["1", "", "3"]],
    ["\n2", ["", "2"]],
    ["5", ["5"]],
    ["1\n\n\n", ["1"]],
    ["", []],
    [" \r\n", []],
    ['"two\nlines"\n7', ['"two\nlines"', "7"]],
    ['"a ""b"" c"\n7', ['"a ""b"" c"', "7"]],
    ['5"\n7', ['5"', "7"]],
  ])("%j", (text, cells) => {
    expect(readPastedColumn(text)).toEqual(cells);
  });

  test("more than one column is refused", () => {
    expect(readPastedColumn("ABC\t1\nDEF\t2")).toBeNull();
    expect(readPastedColumn("1\n2\t3")).toBeNull();
  });
});

describe("planPaste", () => {
  const noEdits = () => undefined;
  const filled = ({ cells }: PastePlan) =>
    cells.map((cell) => [cell.row.variantId, cell.toQuantity]);

  test("a row that cannot be edited uses up its value", () => {
    const rows = [
      row("a"),
      row("b", { tracked: false }),
      row("c", { available: null }),
      row("d", { deleted: true }),
      row("e"),
    ];
    const plan = planPaste(["1", "2", "3", "4", "5"], rows, 0, noEdits);
    expect(filled(plan)).toEqual([
      ["a", 1],
      ["e", 5],
    ]);
    expect(plan.refused.map(({ row, value }) => [row, value])).toEqual([
      ["b", "2"],
      ["c", "3"],
      ["d", "4"],
    ]);
  });

  test("wrong and blank values leave their row alone", () => {
    const plan = planPaste(
      ["1,250", "", "ten", "-4", "7"],
      ["a", "b", "c", "d", "e"].map((id) => row(id)),
      0,
      noEdits,
    );
    expect(filled(plan)).toEqual([
      ["a", 1250],
      ["e", 7],
    ]);
    expect(plan.blank).toBe(1);
    expect(plan.refused).toHaveLength(2);
  });

  test("values after the last row are reported", () => {
    const plan = planPaste(
      ["1", "2", "3", "", "4"],
      [row("a"), row("b")],
      1,
      noEdits,
    );
    expect(filled(plan)).toEqual([["b", 1]]);
    expect(plan.beyond).toEqual(["2", "3", "4"]);
  });

  test("the first number of an existing edit decides what is unchanged", () => {
    const plan = planPaste(
      ["8", "10"],
      [row("a"), row("b")],
      0,
      ({ variantId }) => (variantId === "a" ? 8 : undefined),
    );
    expect(plan.unchanged).toBe(2);
    expect(plan.cells[0].fromQuantity).toBe(8);
  });

  test("one text sums up the paste", () => {
    const plan = planPaste(
      ["1", "", "x", "10", "5"],
      [row("a"), row("b"), row("c"), row("d")],
      0,
      noEdits,
    );
    expect(describePaste(plan, false)).toBe(
      '2 cells filled. 1 already had the pasted number. 1 blank cell skipped. 1 value not accepted. 1 value not filled, starting with "5", because the list ended.',
    );
    expect(describePaste(plan, true)).toContain("could not be loaded");
  });
});
