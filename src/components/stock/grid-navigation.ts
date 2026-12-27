import type { VirtualItem } from "@tanstack/react-virtual";

export interface CellPosition {
  row: number;
  column: number;
}

export type Direction = "down" | "left" | "right";

interface GridSize {
  rows: number;
  columns: number;
  pageRows: number;
}

interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** Returns null when the key does not move between cells. */
export function moveCell(
  { row, column }: CellPosition,
  { key, ctrlKey, metaKey, altKey, shiftKey }: KeyPress,
  { rows, columns, pageRows }: GridSize,
): CellPosition | null {
  if (altKey || shiftKey) return null;
  const lastRow = rows - 1;
  const lastColumn = columns - 1;

  if (ctrlKey || metaKey) {
    if (key === "Home") return { row: 0, column: 0 };
    if (key === "End") return { row: lastRow, column: lastColumn };
    return null;
  }

  switch (key) {
    case "ArrowUp":
      return { row: Math.max(0, row - 1), column };
    case "ArrowDown":
      return { row: Math.min(lastRow, row + 1), column };
    case "ArrowLeft":
      return { row, column: Math.max(0, column - 1) };
    case "ArrowRight":
      return { row, column: Math.min(lastColumn, column + 1) };
    case "Home":
      return { row, column: 0 };
    case "End":
      return { row, column: lastColumn };
    case "PageUp":
      return { row: Math.max(0, row - pageRows), column };
    case "PageDown":
      return { row: Math.min(lastRow, row + pageRows), column };
    default:
      return null;
  }
}

export function stepCell(
  { row, column }: CellPosition,
  direction: Direction,
  { rows, columns }: Pick<GridSize, "rows" | "columns">,
): CellPosition {
  return {
    row: direction === "down" ? Math.min(rows - 1, row + 1) : row,
    column: {
      down: column,
      left: Math.max(0, column - 1),
      right: Math.min(columns - 1, column + 1),
    }[direction],
  };
}

/** Keeps the focused row in the page after it scrolls out of view, so focus is not lost. */
export function includeRow(indexes: number[], row: number) {
  return indexes.includes(row)
    ? indexes
    : [...indexes, row].sort((a, b) => a - b);
}

type Placed = Pick<VirtualItem, "index" | "start" | "end">;

export type BodyPart =
  | { type: "row"; index: number }
  | { type: "gap"; before: number | "end"; height: number };

/** Lists the rendered rows, with a gap wherever rows are left out. */
export function bodyParts(items: Placed[], totalHeight: number): BodyPart[] {
  const parts: BodyPart[] = [];
  let bottom = 0;

  for (const { index, start, end } of items) {
    if (start > bottom) {
      parts.push({ type: "gap", before: index, height: start - bottom });
    }
    parts.push({ type: "row", index });
    bottom = end;
  }
  if (totalHeight > bottom) {
    parts.push({ type: "gap", before: "end", height: totalHeight - bottom });
  }
  return parts;
}
