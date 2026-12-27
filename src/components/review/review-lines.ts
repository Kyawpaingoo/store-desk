import {
  editProblem,
  isChangedInShopify,
  type EditProblem,
  type StockEdit,
  type StockEdits,
} from "@/components/stock/stock-edits";
import { BATCH_MAX_LINES } from "@/modules/stock-batches/stock-batch";
import type { StockLocation } from "@/modules/stock/stock-query";

export interface ReviewLine {
  key: string;
  edit: StockEdit;
  locationName: string;
  difference: number;
  /** Null when the line can be saved. */
  problem: EditProblem | null;
  isChanged: boolean;
}

export interface StockSave {
  note: string | null;
  lines: {
    variantId: string;
    locationId: string;
    fromQuantity: number;
    toQuantity: number;
  }[];
}

export function reviewLines(
  edits: StockEdits,
  locations: StockLocation[],
): ReviewLine[] {
  const names = new Map(locations.map(({ id, name }) => [id, name]));

  return [...edits].map(([key, edit]) => {
    const locationName = names.get(edit.locationId);
    return {
      key,
      edit,
      locationName: locationName ?? "Unknown location",
      difference: edit.toQuantity - edit.fromQuantity,
      problem: locationName === undefined ? "locationGone" : editProblem(edit),
      isChanged: isChangedInShopify(edit),
    };
  });
}

export function needsAttention({ problem, isChanged }: ReviewLine) {
  return problem !== null || isChanged;
}

/** The lines of the next save. The others stay on the page. */
export function linesToSave(lines: ReviewLine[]) {
  return lines
    .filter(({ problem }) => problem === null)
    .slice(0, BATCH_MAX_LINES);
}

export function toStockSave(lines: ReviewLine[], note: string): StockSave {
  return {
    note: note.trim() || null,
    lines: lines.map(({ edit }) => ({
      variantId: edit.row.variantId,
      locationId: edit.locationId,
      fromQuantity: edit.fromQuantity,
      toQuantity: edit.toQuantity,
    })),
  };
}
