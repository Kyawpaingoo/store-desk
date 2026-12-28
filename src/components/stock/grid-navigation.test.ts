import { describe, expect, test } from "vitest";
import { moveCell } from "./grid-navigation";

const size = { rows: 100, columns: 6, pageRows: 20 };
const press = (key: string, modifiers = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

describe("moveCell", () => {
  test.each([
    ["ArrowUp", 49, 3],
    ["ArrowDown", 51, 3],
    ["ArrowLeft", 50, 2],
    ["ArrowRight", 50, 4],
    ["Home", 50, 0],
    ["End", 50, 5],
    ["PageUp", 30, 3],
    ["PageDown", 70, 3],
  ])("%s moves to row %i, column %i", (key, row, column) => {
    expect(moveCell({ row: 50, column: 3 }, press(key), size)).toEqual({
      row,
      column,
    });
  });

  test.each(["ArrowUp", "ArrowLeft", "PageUp"])(
    "%s stays inside the first cell",
    (key) => {
      const first = { row: 0, column: 0 };
      expect(moveCell(first, press(key), size)).toEqual(first);
    },
  );

  test.each(["ArrowDown", "ArrowRight", "PageDown"])(
    "%s stays inside the last cell",
    (key) => {
      const last = { row: 99, column: 5 };
      expect(moveCell(last, press(key), size)).toEqual(last);
    },
  );

  test.each(["ctrlKey", "metaKey"])("%s with Home and End", (modifier) => {
    const from = { row: 50, column: 3 };
    const held = { [modifier]: true };
    expect(moveCell(from, press("Home", held), size)).toEqual({
      row: 0,
      column: 0,
    });
    expect(moveCell(from, press("End", held), size)).toEqual({
      row: 99,
      column: 5,
    });
  });

  test.each([
    press("Tab"),
    press("a"),
    press("ArrowLeft", { altKey: true }),
    press("ArrowDown", { ctrlKey: true }),
  ])("%o does not move", (event) => {
    expect(moveCell({ row: 50, column: 3 }, event, size)).toBeNull();
  });
});
