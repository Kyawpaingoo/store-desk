"use client";

import { useRef } from "react";
import type { Notice } from "@/components/stock/grid-notice";
import type { CellEdit } from "@/components/stock/stock-edits";
import {
  describePaste,
  planPaste,
  readPastedColumn,
} from "@/components/stock/stock-paste";
import type { ListedRow } from "@/components/stock/stock-row";

export interface LoadedRows {
  rows: ListedRow[];
  hasFailed: boolean;
}

interface PasteColumnOptions {
  rows: ListedRow[];
  hasMore: boolean;
  editedFrom: (row: ListedRow) => number | undefined;
  /** Loads pages until the list has this many rows. Null when another list is on screen by then. */
  onLoadRows: (count: number) => Promise<LoadedRows | null>;
  onEdit: (cells: CellEdit[]) => void;
  onNotice: (notice: Notice) => void;
}

export function usePasteColumn({
  rows,
  hasMore,
  editedFrom,
  onLoadRows,
  onEdit,
  onNotice,
}: PasteColumnOptions) {
  const isLoading = useRef(false);

  return async function paste(text: string, start: number) {
    if (isLoading.current) {
      onNotice({
        text: "The last paste is still loading rows. Paste again when it is done.",
      });
      return;
    }
    const values = readPastedColumn(text);
    if (values === null) {
      onNotice({
        text: "Nothing was pasted, because the copied cells have more than one column. Copy only the column with the quantities.",
      });
      return;
    }
    if (values.length === 0) {
      onNotice({
        text: "Nothing was pasted, because the copied cells are empty.",
      });
      return;
    }

    let target: LoadedRows | null = { rows, hasFailed: false };
    const needed = start + values.length;
    if (needed > rows.length && hasMore) {
      onNotice({ text: "Loading more rows for the pasted values..." });
      isLoading.current = true;
      target = await onLoadRows(needed).finally(() => {
        isLoading.current = false;
      });
    }
    // Rows can move while others load, so the first row is found again by its ID.
    const firstId = rows[start].variantId;
    const first =
      target?.rows.findIndex((row) => row.variantId === firstId) ?? -1;
    if (target === null || first === -1) {
      onNotice({
        text: "Nothing was pasted, because the list changed while more rows were loading. Paste again.",
      });
      return;
    }

    const plan = planPaste(values, target.rows, first, editedFrom);
    onEdit(plan.cells);
    onNotice({
      text: describePaste(plan, target.hasFailed),
      refused: plan.refused,
    });
  };
}
