import type { StockRow } from "@/modules/stock/stock-query";
import { NOTE_MAX_LENGTH } from "@/modules/stock-batches/stock-batch";
import {
  readOnlyReason,
  type ListedRow,
  type ReadOnlyReason,
} from "./stock-row";

export interface StockEdit {
  locationId: string;
  /** The newest known content of the variant, which can differ from what the user saw. */
  row: ListedRow;
  /** The number the user saw at the first edit. */
  fromQuantity: number;
  toQuantity: number;
  locationGone: boolean;
}

export type StockEdits = ReadonlyMap<string, StockEdit>;

export interface StockEditsState {
  edits: StockEdits;
  note: string;
}

export interface CellEdit {
  row: ListedRow;
  /** The number on screen when the edit started. */
  fromQuantity: number;
  toQuantity: number;
}

export type StockEditsAction =
  | { type: "set"; locationId: string; cells: CellEdit[] }
  | { type: "remove"; keys: string[] }
  | { type: "saved"; lines: { key: string; toQuantity: number }[] }
  | { type: "discardAll" }
  | { type: "setNote"; note: string }
  | {
      type: "refresh";
      locationId: string;
      /** Everything at the location. Null when the location is gone. */
      rows: StockRow[] | null;
    };

export const NO_EDITS: StockEditsState = { edits: new Map(), note: "" };

export function editKey(locationId: string, variantId: string) {
  return `${locationId}:${variantId}`;
}

export function stockEditsReducer(
  state: StockEditsState,
  action: StockEditsAction,
): StockEditsState {
  switch (action.type) {
    case "set": {
      const edits = new Map(state.edits);
      for (const cell of action.cells) {
        setCell(edits, action.locationId, cell);
      }
      return { ...state, edits };
    }
    case "remove": {
      const edits = new Map(state.edits);
      for (const key of action.keys) edits.delete(key);
      return { ...state, edits };
    }
    case "saved": {
      const edits = new Map(state.edits);
      // The user can have changed the cell again while the save was on its way.
      for (const { key, toQuantity } of action.lines) {
        if (edits.get(key)?.toQuantity === toQuantity) edits.delete(key);
      }
      return { ...state, edits };
    }
    case "discardAll":
      return NO_EDITS;
    case "setNote":
      return { ...state, note: action.note.slice(0, NOTE_MAX_LENGTH) };
    case "refresh": {
      const { locationId, rows } = action;
      const current = new Map(rows?.map((row) => [row.variantId, row]));
      const edits = new Map(state.edits);
      for (const [key, edit] of edits) {
        if (edit.locationId !== locationId) continue;
        const row = current.get(edit.row.variantId) ?? {
          ...edit.row,
          deleted: true as const,
        };
        edits.set(
          key,
          rows
            ? { ...edit, row, locationGone: false }
            : { ...edit, locationGone: true },
        );
      }
      return { ...state, edits };
    }
  }
}

function setCell(
  edits: Map<string, StockEdit>,
  locationId: string,
  { row, fromQuantity, toQuantity }: CellEdit,
) {
  const key = editKey(locationId, row.variantId);
  const existing = edits.get(key);
  if (toQuantity === (existing?.fromQuantity ?? fromQuantity)) {
    edits.delete(key);
  } else if (existing) {
    edits.set(key, { ...existing, toQuantity });
  } else {
    edits.set(key, {
      locationId,
      row,
      fromQuantity,
      toQuantity,
      locationGone: false,
    });
  }
}

export type EditProblem = ReadOnlyReason | "locationGone";

/** Why the edit cannot be saved, or null when it can. */
export function editProblem({
  row,
  locationGone,
}: StockEdit): EditProblem | null {
  return locationGone ? "locationGone" : readOnlyReason(row);
}

export function isChangedInShopify(edit: StockEdit) {
  return editProblem(edit) === null && edit.row.available !== edit.fromQuantity;
}
