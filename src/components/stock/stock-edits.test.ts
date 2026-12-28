import { describe, expect, test } from "vitest";
import { NOTE_MAX_LENGTH } from "@/modules/stock-batches/stock-batch";
import {
  editKey,
  editProblem,
  isChangedInShopify,
  NO_EDITS,
  stockEditsReducer,
  type StockEditsAction,
  type StockEditsState,
} from "./stock-edits";
import { stockStatus } from "./stock-format";
import type { ListedRow } from "./stock-row";

const row = (variantId: string, available: number | null = 10): ListedRow => ({
  variantId,
  sku: variantId,
  productTitle: "Shirt",
  variantTitle: "M",
  tracked: true,
  available,
  lastSyncedAt: "2026-12-01T00:00:00.000Z",
});

const set = (
  shown: ListedRow,
  toQuantity: number,
  { locationId = "l1" } = {},
): StockEditsAction => ({
  type: "set",
  locationId,
  cells: [{ row: shown, fromQuantity: shown.available ?? 0, toQuantity }],
});

const refresh = (
  rows: ListedRow[] | null,
  locationId = "l1",
): StockEditsAction => ({ type: "refresh", locationId, rows });

const run = (...actions: StockEditsAction[]): StockEditsState =>
  actions.reduce(stockEditsReducer, NO_EDITS);
const editOf = (state: StockEditsState, variantId = "a", locationId = "l1") => {
  const edit = state.edits.get(editKey(locationId, variantId));
  if (!edit) throw new Error("There is no such edit.");
  return edit;
};

describe("setting a quantity", () => {
  test("the number of the first edit stays, also when the row has a newer one", () => {
    const state = run(set(row("a", 10), 12), set(row("a", 30), 15));
    expect(editOf(state)).toMatchObject({ fromQuantity: 10, toQuantity: 15 });
  });

  test("going back to the first number removes the edit", () => {
    expect(run(set(row("a", 10), 12), set(row("a", 30), 10)).edits.size).toBe(
      0,
    );
    expect(run(set(row("a", 10), 10)).edits.size).toBe(0);
  });

  test("one variant has separate edits at two locations", () => {
    const state = run(
      set(row("a", 10), 12),
      set(row("a", 4), 5, { locationId: "l2" }),
    );
    expect(state.edits.size).toBe(2);
    expect(editOf(state, "a", "l2").fromQuantity).toBe(4);
  });

  test("the other edits keep their identity", () => {
    const before = run(set(row("a"), 12));
    const after = stockEditsReducer(before, set(row("b"), 3));
    expect(editOf(after)).toBe(editOf(before));
  });
});

describe("loading the stock again", () => {
  test("keeps the edit and shows that the number changed", () => {
    const edit = editOf(run(set(row("a", 10), 12), refresh([row("a", 11)])));
    expect(edit).toMatchObject({ fromQuantity: 10, toQuantity: 12 });
    expect(edit.row.available).toBe(11);
    expect(isChangedInShopify(edit)).toBe(true);
    expect(stockStatus(row("a"), edit)).toBe("changed");
  });

  test("a new title is not a changed number", () => {
    const renamed = { ...row("a", 10), productTitle: "Vest" };
    const edit = editOf(run(set(row("a", 10), 12), refresh([renamed])));
    expect(edit.row.productTitle).toBe("Vest");
    expect(isChangedInShopify(edit)).toBe(false);
  });

  test.each([
    ["deleted", []],
    ["notTracked", [{ ...row("a"), tracked: false }]],
    ["notStocked", [row("a", null)]],
    ["locationGone", null],
  ])("an edit that became %s stays, and can come back", (problem, rows) => {
    const state = run(set(row("a"), 12), refresh(rows));
    expect(editProblem(editOf(state))).toBe(problem);
    expect(isChangedInShopify(editOf(state))).toBe(false);
    expect(editOf(state).toQuantity).toBe(12);

    const later = stockEditsReducer(state, refresh([row("a")]));
    expect(editProblem(editOf(later))).toBeNull();
  });

  test("changes only the edits of that location", () => {
    const state = run(
      set(row("a"), 12),
      set(row("a"), 12, { locationId: "l2" }),
      refresh(null),
    );
    expect(editProblem(editOf(state, "a", "l2"))).toBeNull();
  });
});

test("removing, discarding and the note", () => {
  const state = run(
    set(row("a"), 12),
    set(row("b"), 3),
    { type: "setNote", note: "x".repeat(NOTE_MAX_LENGTH + 5) },
    { type: "remove", keys: [editKey("l1", "a")] },
  );
  expect([...state.edits.keys()]).toEqual([editKey("l1", "b")]);
  expect(state.note).toHaveLength(NOTE_MAX_LENGTH);
  expect(stockEditsReducer(state, { type: "discardAll" })).toBe(NO_EDITS);
});

test("a save removes only the numbers it sent", () => {
  const state = run(set(row("a"), 12), set(row("b"), 14), {
    type: "saved",
    lines: [
      { key: editKey("l1", "a"), toQuantity: 12 },
      { key: editKey("l1", "b"), toQuantity: 13 },
    ],
  });
  expect([...state.edits.keys()]).toEqual([editKey("l1", "b")]);
});
