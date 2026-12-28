"use client";

import {
  functionalUpdate,
  useTable,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { flushSync } from "react-dom";
import { useColumnWidths } from "@/hooks/use-column-widths";
import { cn } from "@/lib/utils";
import type { StockSort } from "@/modules/stock/stock-query";
import { CLEAR_EDIT_ATTRIBUTE } from "./edited-quantity";
import { GridNotice, type Notice } from "./grid-notice";
import {
  moveCell,
  stepCell,
  type CellPosition,
  type Direction,
} from "./grid-navigation";
import { QUANTITY_ERROR } from "./quantity";
import { QuantityEditor } from "./quantity-editor";
import { stockColumns, stockFeatures } from "./stock-columns";
import { editKey, type CellEdit } from "./stock-edits";
import { useStockEdits, useStockEditsDispatch } from "./stock-edits-provider";
import { GridRow, ROW_HEIGHT } from "./stock-grid-row";
import { StockHeaderCell } from "./stock-header-cell";
import { StockPager } from "./stock-pager";
import { pasteColumn, shorten } from "./stock-paste";
import {
  describeRow,
  READ_ONLY_TEXT,
  readOnlyReason,
  type ListedRow,
  type ReadOnlyReason,
} from "./stock-row";
import {
  GRID_PAGE_SIZE,
  stockViewParams,
  type StockView,
} from "./stock-view";

// On a phone the SKU and the quantity stay in view, and the other columns scroll between them.
const PHONE_WIDTHS: Record<string, string> = {
  sku: "max-sm:w-28!",
  available: "max-sm:w-33!",
};

const MAX_VISIBLE_ROWS = 40;
const PINNED = { start: ["sku"], end: [] };

const QUANTITY_COLUMN = stockColumns.findIndex(({ id }) => id === "available");
const READ_ONLY_REASONS = Object.entries(READ_ONLY_TEXT) as [
  ReadOnlyReason,
  string,
][];

const getRowId = (row: ListedRow) => row.variantId;

interface ActiveCell {
  viewKey: string;
  rowId: string;
  /** Where the row was, for when it is no longer in the list. */
  index: number;
  column: number;
}

interface OpenEditor {
  viewKey: string;
  /** The row as the user saw it when the edit started. */
  row: ListedRow;
  initialText: string;
  isTyping: boolean;
}

interface StockGridProps {
  /** The whole list, of which one page is shown. */
  rows: ListedRow[];
  view: StockView;
  /** From 1. It can be past the last page. */
  page: number;
  isUpdating: boolean;
  onPageChange: (page: number) => void;
  onSortChange: (sort: Pick<StockView, "sort" | "direction">) => void;
  onEdit: (cells: CellEdit[]) => void;
  /** Called when the last row, and with it the grid, is gone. */
  onEmptied: () => void;
}

export function StockGrid({
  rows: list,
  view,
  page: requestedPage,
  isUpdating,
  onPageChange,
  onSortChange,
  onEdit,
  onEmptied,
}: StockGridProps) {
  const reasonId = useId();
  const { edits } = useStockEdits();
  const dispatch = useStockEditsDispatch();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [columnSizing, updateWidths] = useColumnWidths();
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);
  const [editor, setEditor] = useState<OpenEditor | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const pageCount = Math.ceil(list.length / GRID_PAGE_SIZE);
  const page = Math.min(requestedPage, pageCount);
  const pageStart = (page - 1) * GRID_PAGE_SIZE;
  // The table needs the same array until something changes.
  const data = useMemo(
    () => list.slice(pageStart, pageStart + GRID_PAGE_SIZE),
    [list, pageStart],
  );

  const viewKey = `${stockViewParams(view)} ${page}`;
  const shownView = useRef(viewKey);
  useLayoutEffect(() => {
    if (shownView.current === viewKey) return;
    shownView.current = viewKey;
    scrollRef.current?.scrollTo({ top: 0 });
  }, [viewKey]);

  const sorting: SortingState = [
    { id: view.sort, desc: view.direction === "desc" },
  ];
  function changeSorting(updater: Updater<SortingState>) {
    const [next] = functionalUpdate(updater, sorting);
    onSortChange({
      sort: next.id as StockSort,
      direction: next.desc ? "desc" : "asc",
    });
  }

  const table = useTable({
    features: stockFeatures,
    columns: stockColumns,
    data,
    getRowId,
    initialState: { columnPinning: PINNED },
    state: { sorting, columnSizing },
    manualSorting: true,
    enableSortingRemoval: false,
    enableMultiSort: false,
    sortDescFirst: false,
    onSortingChange: changeSorting,
    columnResizeMode: "onChange",
    onColumnSizingChange: (updater) =>
      updateWidths((widths) => functionalUpdate(updater, { ...widths })),
  });
  const { rows, rowsById } = table.getRowModel();
  const columns = table.getAllLeafColumns();

  const active = activePosition();

  /** A refresh can move the row to another page. */
  function activePosition(): CellPosition {
    if (activeCell?.viewKey !== viewKey) return { row: 0, column: 0 };
    const { rowId, index, column } = activeCell;
    const row = rowsById[rowId];
    // The first column takes no quantity, so nothing the user types reaches another variant.
    return row
      ? { row: row.index, column }
      : { row: Math.min(index, rows.length - 1), column: 0 };
  }

  if (
    editor &&
    (editor.viewKey !== viewKey || !rowsById[editor.row.variantId])
  ) {
    setEditor(null);
    setNotice({
      text: `${describeRow(editor.row)} moved to another page or left the list, so the number you were typing was not kept.`,
    });
  }

  function editOf({ variantId }: ListedRow) {
    return edits.get(editKey(view.location, variantId));
  }

  /** Goes on to the next pages when the page ends. */
  function paste(text: string) {
    const { cells, notice: result } = pasteColumn(
      text,
      list,
      pageStart + active.row,
      (row) => editOf(row)?.fromQuantity,
    );
    if (cells.length > 0) onEdit(cells);
    setNotice(result);
  }

  // The browser drops the focus when the focused element goes, for example the editor or a row that
  // is not in the list any more. This runs after every render, because each of them can do that.
  const hasFocus = useRef(false);
  useLayoutEffect(() => {
    if (hasFocus.current && document.activeElement === document.body) {
      activeElement(scrollRef.current)?.focus({ preventScroll: true });
    }
  });

  function activate(row: number, column: number) {
    const rowId = rows[row].id;
    setActiveCell((current) =>
      current?.viewKey === viewKey &&
      current.rowId === rowId &&
      current.index === row &&
      current.column === column
        ? current
        : { viewKey, rowId, index: row, column },
    );
  }

  /** Focus follows the active cell, which has to be rendered first. */
  function moveTo({ row, column }: CellPosition, update?: () => void) {
    flushSync(() => {
      update?.();
      activate(row, column);
    });
    const scroller = scrollRef.current;
    if (!scroller) {
      onEmptied();
      return;
    }
    const cell = activeElement(scroller);
    const { scrollLeft } = scroller;
    // An editor that just opened in the cell already has the focus, and closes when it loses it.
    if (!cell?.contains(document.activeElement)) {
      cell?.focus({ preventScroll: true });
    }
    cell?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // The frozen column is always in view, but the browser scrolls sideways to its original place.
    if (columns[column].getIsPinned()) scroller.scrollLeft = scrollLeft;
  }

  function startEditing(index: number, typed?: string) {
    if (isUpdating) return;
    const row = data[index];
    const edit = editOf(row);
    const reason = readOnlyReason(edit?.row ?? row);
    if (reason) {
      setNotice({ text: `${describeRow(row)}: ${READ_ONLY_TEXT[reason]}` });
      return;
    }
    moveTo({ row: index, column: QUANTITY_COLUMN }, () => {
      setNotice(null);
      setEditor({
        viewKey,
        row,
        initialText: typed ?? String(edit?.toQuantity ?? row.available),
        isTyping: typed !== undefined,
      });
    });
  }

  function saveCell({ row: seen }: OpenEditor, toQuantity: number) {
    const row = rowsById[seen.variantId]?.original ?? seen;
    const reason = readOnlyReason(editOf(row)?.row ?? row);
    if (reason || seen.available === null) {
      setNotice({
        text: `${describeRow(row)} was not changed. ${READ_ONLY_TEXT[reason ?? "notStocked"]}`,
      });
      return;
    }
    onEdit([{ row, fromQuantity: seen.available, toQuantity }]);
  }

  function finishEditing(
    open: OpenEditor,
    quantity: number | null,
    direction: Direction | null,
  ) {
    const update = () => {
      setEditor(null);
      if (quantity !== null) saveCell(open, quantity);
    };
    if (direction === null) update();
    else {
      const size = { rows: rows.length, columns: columns.length };
      moveTo(stepCell(active, direction, size), update);
    }
  }

  function clearEdit(index: number) {
    const key = editKey(view.location, data[index].variantId);
    if (!edits.has(key)) return;
    moveTo({ row: index, column: QUANTITY_COLUMN }, () => {
      setNotice(null);
      dispatch({ type: "remove", keys: [key] });
    });
  }

  function handleFocus(event: FocusEvent) {
    hasFocus.current = true;
    const position = cellPosition(event.target);
    if (position) activate(position.row, position.column);
  }

  function handleBlur() {
    // The focus stays here while another window is in front. A move to another cell sets it again.
    if (document.hasFocus()) hasFocus.current = false;
  }

  function handleClick({ target, nativeEvent }: MouseEvent) {
    if (!(target instanceof Element)) return;
    const position = cellPosition(target);
    if (position?.column !== QUANTITY_COLUMN) return;
    if (target.closest(`[${CLEAR_EDIT_ATTRIBUTE}]`)) clearEdit(position.row);
    // A double tap zooms on some phones, so one tap has to be enough there.
    else if (isTouch(nativeEvent)) startEditing(position.row);
  }

  function handleDoubleClick({ target }: MouseEvent) {
    const position = cellPosition(target);
    if (position?.column === QUANTITY_COLUMN) startEditing(position.row);
  }

  function handlePaste(event: ClipboardEvent) {
    event.preventDefault();
    if (isUpdating) return;
    if (active.column !== QUANTITY_COLUMN) {
      setNotice({
        text: "Nothing was pasted. Choose a cell in the Available column first.",
      });
      return;
    }
    paste(event.clipboardData.getData("text/plain"));
  }

  function handleKeyDown(event: KeyboardEvent) {
    const scroller = scrollRef.current;
    if (!scroller) return;

    if (active.column === QUANTITY_COLUMN && !hasModifier(event)) {
      const isDigit = /^\d$/.test(event.key);
      if (isDigit || event.key === "Enter" || event.key === "F2") {
        event.preventDefault();
        startEditing(active.row, isDigit ? event.key : undefined);
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        clearEdit(active.row);
        return;
      }
    }

    const visibleHeight = scroller.clientHeight - ROW_HEIGHT;
    const next = moveCell(active, event, {
      rows: rows.length,
      columns: columns.length,
      pageRows: Math.max(1, Math.floor(visibleHeight / ROW_HEIGHT) - 1),
    });
    if (!next) return;
    event.preventDefault();
    moveTo(next);
  }

  function editorFor(row: ListedRow) {
    if (editor?.viewKey !== viewKey || editor.row.variantId !== row.variantId) {
      return null;
    }
    return (
      <QuantityEditor
        label={`Available for ${describeRow(row)}`}
        initialText={editor.initialText}
        isTyping={editor.isTyping}
        onFinish={(quantity, direction) =>
          finishEditing(editor, quantity, direction)
        }
        onCancel={() => moveTo(active, () => setEditor(null))}
        onRefused={(text) => {
          setEditor(null);
          setNotice({
            text: `${describeRow(row)} was not changed, because ${shorten(text)} is not accepted. ${QUANTITY_ERROR}`,
          });
        }}
        onPasteColumn={(text) => {
          moveTo(active, () => setEditor(null));
          paste(text);
        }}
      />
    );
  }

  return (
    <>
      <GridNotice
        notice={notice}
        onDismiss={() => {
          setNotice(null);
          activeElement(scrollRef.current)?.focus({ preventScroll: true });
        }}
      />
      <div
        ref={scrollRef}
        className="min-h-60 flex-initial scroll-ps-(--sku-width) overflow-auto rounded-lg border max-sm:scroll-ps-28 max-sm:scroll-pe-33"
        style={
          {
            maxHeight: MAX_VISIBLE_ROWS * ROW_HEIGHT,
            scrollPaddingTop: ROW_HEIGHT,
            "--sku-width": `${columns[0].getSize()}px`,
          } as CSSProperties
        }
      >
        <table
          role="grid"
          aria-label="Stock"
          aria-busy={isUpdating}
          aria-rowcount={list.length + 1}
          className="w-full table-fixed border-separate border-spacing-0 text-sm"
          style={{ minWidth: table.getTotalSize() }}
        >
          <colgroup>
            {columns.map((column) => (
              <col
                key={column.id}
                className={PHONE_WIDTHS[column.id]}
                style={{
                  width: column.getCanResize() ? column.getSize() : undefined,
                }}
              />
            ))}
          </colgroup>
          <thead>
            <tr aria-rowindex={1}>
              {table.getFlatHeaders().map((header) => (
                <StockHeaderCell
                  key={header.id}
                  title={header.column.columnDef.meta?.title ?? header.id}
                  numeric={header.column.columnDef.meta?.numeric ?? false}
                  frozen={header.column.getIsPinned() !== false}
                  pinnedOnPhone={header.column.id in PHONE_WIDTHS}
                  resizable={header.column.getCanResize()}
                  sorted={
                    header.column.getCanSort()
                      ? header.column.getIsSorted()
                      : null
                  }
                  onSort={() => header.column.toggleSorting()}
                  width={header.getSize()}
                  minWidth={header.column.columnDef.minSize ?? 0}
                  maxWidth={header.column.columnDef.maxSize ?? 0}
                  onDragStart={header.getResizeHandler()}
                  onWidthChange={(width) =>
                    table.setColumnSizing((widths) => ({
                      ...widths,
                      [header.column.id]: width,
                    }))
                  }
                />
              ))}
            </tr>
          </thead>
          <tbody
            onFocus={handleFocus}
            onBlur={handleBlur}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            className={cn(isUpdating && "opacity-60")}
          >
            {rows.map((row, index) => (
              <GridRow
                key={row.id}
                row={row}
                index={index}
                listIndex={pageStart + index}
                activeColumn={index === active.row ? active.column : null}
                edit={editOf(row.original)}
                editor={editorFor(row.original)}
                reasonId={reasonId}
              />
            ))}
          </tbody>
        </table>
        {READ_ONLY_REASONS.map(([reason, text]) => (
          <p key={reason} id={`${reasonId}-${reason}`} hidden>
            {text}
          </p>
        ))}
      </div>
      {pageCount > 1 && (
        <StockPager
          page={page}
          pageCount={pageCount}
          rowCount={list.length}
          onPageChange={onPageChange}
        />
      )}
    </>
  );
}

/** The one cell that can take the focus with Tab. */
function activeElement(scroller: HTMLElement | null) {
  return scroller?.querySelector<HTMLElement>('tbody [tabindex="0"]');
}

function cellPosition(target: EventTarget): CellPosition | null {
  if (!(target instanceof Element) || target.closest("input")) return null;
  const cell = target.closest<HTMLTableCellElement>("th, td");
  const row = cell?.closest("tr")?.dataset.index;
  return cell && row !== undefined
    ? { row: Number(row), column: cell.cellIndex }
    : null;
}

function isTouch(event: globalThis.MouseEvent) {
  return event instanceof PointerEvent && event.pointerType !== "mouse";
}

function hasModifier({ ctrlKey, metaKey, altKey }: KeyboardEvent) {
  return ctrlKey || metaKey || altKey;
}
