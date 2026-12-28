import { formatCount } from "@/components/format";
import { parseQuantity, QUANTITY_ERROR } from "./quantity";
import type { CellEdit } from "./stock-edits";
import {
  describeRow,
  READ_ONLY_TEXT,
  readOnlyReason,
  type ListedRow,
} from "./stock-row";

// One cell per line. A cell that holds a line break or a tab is quoted, and its quotes are doubled.
const CELL = /"(?:[^"]|"")*"(?=\n|$)|[^\n]*/y;

/** Returns null when the text has more than one column. */
export function readPastedColumn(text: string): string[] | null {
  const lines = text.replace(/\r\n?/g, "\n");
  const cells: string[] = [];
  let position = 0;
  while (position <= lines.length) {
    CELL.lastIndex = position;
    const [cell] = CELL.exec(lines) ?? [""];
    if (!cell.startsWith('"') && cell.includes("\t")) return null;
    cells.push(cell);
    position += cell.length + 1;
  }
  while (cells.length > 0 && cells.at(-1)?.trim() === "") cells.pop();
  return cells;
}

export interface RefusedValue {
  value: string;
  row: string;
  reason: string;
}

export interface PastePlan {
  cells: CellEdit[];
  unchanged: number;
  blank: number;
  refused: RefusedValue[];
  /** The values that had no row. */
  beyond: string[];
}

/** Every value belongs to one row, so a refused value never moves the ones after it. */
export function planPaste(
  values: string[],
  rows: ListedRow[],
  start: number,
  editedFrom: (row: ListedRow) => number | undefined,
): PastePlan {
  const plan: PastePlan = {
    cells: [],
    unchanged: 0,
    blank: 0,
    refused: [],
    beyond: [],
  };

  for (const [offset, value] of values.entries()) {
    if (value.trim() === "") {
      plan.blank += 1;
      continue;
    }
    const row = rows.at(start + offset);
    if (!row) {
      plan.beyond.push(value);
      continue;
    }

    const readOnly = readOnlyReason(row);
    const toQuantity = parseQuantity(value);
    if (readOnly || toQuantity === null || row.available === null) {
      plan.refused.push({
        value,
        row: describeRow(row),
        reason: readOnly ? READ_ONLY_TEXT[readOnly] : QUANTITY_ERROR,
      });
      continue;
    }

    const fromQuantity = editedFrom(row) ?? row.available;
    if (toQuantity === fromQuantity) plan.unchanged += 1;
    plan.cells.push({ row, fromQuantity, toQuantity });
  }
  return plan;
}

export function describePaste({ cells, unchanged, blank, refused, beyond }: PastePlan) {
  const parts = [`${count(cells.length, "cell")} filled.`];
  if (unchanged > 0) {
    parts.push(`${formatCount(unchanged)} already had the pasted number.`);
  }
  if (blank > 0) parts.push(`${count(blank, "blank cell")} skipped.`);
  if (refused.length > 0) {
    parts.push(`${count(refused.length, "value")} not accepted.`);
  }
  if (beyond.length > 0) {
    parts.push(
      `${count(beyond.length, "value")} not filled, starting with ${shorten(beyond[0])}, because the list ended.`,
    );
  }
  return parts.join(" ");
}

/** The edits of a paste, and what to tell the user. */
export function pasteColumn(
  text: string,
  rows: ListedRow[],
  start: number,
  editedFrom: (row: ListedRow) => number | undefined,
): { cells: CellEdit[]; notice: { text: string; refused?: RefusedValue[] } } {
  const values = readPastedColumn(text);
  if (values === null) {
    return nothingPasted(
      "the copied cells have more than one column. Copy only the column with the quantities.",
    );
  }
  if (values.length === 0) return nothingPasted("the copied cells are empty.");

  const plan = planPaste(values, rows, start, editedFrom);
  return {
    cells: plan.cells,
    notice: { text: describePaste(plan), refused: plan.refused },
  };
}

function nothingPasted(reason: string) {
  return {
    cells: [],
    notice: { text: `Nothing was pasted, because ${reason}` },
  };
}

export function shorten(value: string) {
  const text = value.trim().replace(/\s+/g, " ");
  return `"${text.length > 30 ? `${text.slice(0, 30)}...` : text}"`;
}

function count(amount: number, noun: string) {
  return `${formatCount(amount)} ${noun}${amount === 1 ? "" : "s"}`;
}
