"use client";

import {
  functionalUpdate,
  useTable,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { flushSync } from "react-dom";
import { useColumnWidths } from "@/hooks/use-column-widths";
import { usePasteColumn, type LoadedRows } from "@/hooks/use-paste-column";
import { cn } from "@/lib/utils";
import type { StockSort } from "@/modules/stock/stock-query";
import { CLEAR_EDIT_ATTRIBUTE } from "./edited-quantity";
import { GridNotice, type Notice } from "./grid-notice";
import {
  bodyParts,
  includeRow,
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
import { StockGridFooter, type LoadMoreResult } from "./stock-grid-footer";
import { GridRow, ROW_HEIGHT } from "./stock-grid-row";
import { StockHeaderCell } from "./stock-header-cell";
import { shorten } from "./stock-paste";
import {
  describeRow,
  READ_ONLY_TEXT,
  readOnlyReason,
  type ListedRow,
  type ReadOnlyReason,
} from "./stock-row";
import { stockViewParams, type StockView } from "./stock-view";

// Together with the height limit below, this keeps fewer than 60 rows in the page.
const OVERSCAN = 6;
const MAX_VISIBLE_ROWS = 40;
const LOAD_AHEAD = 100 * ROW_HEIGHT;
const SERVER_RECT = { width: 1200, height: 20 * ROW_HEIGHT };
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
  rows: ListedRow[];
  view: StockView;
  isUpdating: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMoreError: Error | null;
  onLoadMore: () => Promise<LoadMoreResult>;
  onLoadRows: (count: number) => Promise<LoadedRows | null>;
  onRestart: () => void;
  onSortChange: (sort: Pick<StockView, "sort" | "direction">) => void;
  onEdit: (cells: CellEdit[]) => void;
  /** Called when the last row, and with it the grid, is gone. */
  onEmptied: () => void;
}

export function StockGrid({
  rows: data,
  view,
  isUpdating,
  hasMore,
  isLoadingMore,
  loadMoreError,
  onLoadMore,
  onLoadRows,
  onRestart,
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

  const viewKey = stockViewParams(view).toString();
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

  const active: CellPosition =
    activeCell?.viewKey === viewKey
      ? {
          row:
            rowsById[activeCell.rowId]?.index ??
            Math.min(activeCell.index, rows.length - 1),
          column: activeCell.column,
        }
      : { row: 0, column: 0 };

  // eslint-disable-next-line react-hooks/incompatible-library -- The virtualizer stays in this component. GridRow receives plain values, never its functions.
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => rows[index].id,
    rangeExtractor: (range) =>
      includeRow(defaultRangeExtractor(range), active.row),
    overscan: OVERSCAN,
    initialRect: SERVER_RECT,
  });

  function editOf({ variantId }: ListedRow) {
    return edits.get(editKey(view.location, variantId));
  }

  const paste = usePasteColumn({
    rows: data,
    hasMore,
    editedFrom: (row) => editOf(row)?.fromQuantity,
    onLoadRows,
    onEdit,
    onNotice: setNotice,
  });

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

  /** The target row may not be in the page yet, and only a rendered cell can take focus. */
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
    void paste(event.clipboardData.getData("text/plain"), active.row);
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
          void paste(text, active.row);
        }}
      />
    );
  }

  function handleScroll() {
    const element = scrollRef.current;
    if (!element || !hasMore || isLoadingMore || isUpdating || loadMoreError) {
      return;
    }
    const { scrollHeight, scrollTop, clientHeight } = element;
    if (scrollHeight - scrollTop - clientHeight < LOAD_AHEAD) {
      void onLoadMore();
    }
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
        onScroll={handleScroll}
        className="min-h-60 w-fit max-w-full flex-initial overflow-auto rounded-lg border"
        style={{
          maxHeight: MAX_VISIBLE_ROWS * ROW_HEIGHT,
          scrollPaddingTop: ROW_HEIGHT,
          scrollPaddingInlineStart: columns[0].getSize(),
        }}
      >
        <table
          role="grid"
          aria-label="Stock"
          aria-busy={isUpdating}
          aria-rowcount={hasMore ? -1 : rows.length + 1}
          className="table-fixed border-separate border-spacing-0 text-sm"
          style={{ width: table.getTotalSize() }}
        >
          <colgroup>
            {columns.map((column) => (
              <col key={column.id} style={{ width: column.getSize() }} />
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
            {bodyParts(
              virtualizer.getVirtualItems(),
              virtualizer.getTotalSize(),
            ).map((part) =>
              part.type === "gap" ? (
                <tr key={`gap-${part.before}`} aria-hidden="true">
                  <td
                    colSpan={columns.length}
                    className="p-0"
                    style={{ height: part.height }}
                  />
                </tr>
              ) : (
                <GridRow
                  key={rows[part.index].id}
                  row={rows[part.index]}
                  index={part.index}
                  activeColumn={
                    part.index === active.row ? active.column : null
                  }
                  edit={editOf(data[part.index])}
                  editor={editorFor(data[part.index])}
                  reasonId={reasonId}
                />
              ),
            )}
          </tbody>
        </table>
        <StockGridFooter
          rowCount={rows.length}
          hasMore={hasMore}
          isLoading={isLoadingMore}
          error={loadMoreError}
          onLoadMore={onLoadMore}
          onRestart={onRestart}
        />
        {READ_ONLY_REASONS.map(([reason, text]) => (
          <p key={reason} id={`${reasonId}-${reason}`} hidden>
            {text}
          </p>
        ))}
      </div>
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
