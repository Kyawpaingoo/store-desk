"use client";

import {
  FlexRender,
  functionalUpdate,
  useTable,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { useColumnWidths } from "@/hooks/use-column-widths";
import { cn } from "@/lib/utils";
import type { StockRow, StockSort } from "@/modules/stock/stock-query";
import { bodyParts, includeRow, moveCell } from "./grid-navigation";
import { stockColumns, stockFeatures, type StockTableRow } from "./stock-columns";
import { StockGridFooter, type LoadMoreResult } from "./stock-grid-footer";
import { StockHeaderCell } from "./stock-header-cell";
import { stockViewParams, type StockView } from "./stock-view";

const ROW_HEIGHT = 36;
// Together with the height limit below, this keeps fewer than 60 rows in the page.
const OVERSCAN = 6;
const MAX_VISIBLE_ROWS = 40;
const LOAD_AHEAD = 100 * ROW_HEIGHT;
const SERVER_RECT = { width: 1200, height: 20 * ROW_HEIGHT };
const PINNED = { start: ["sku"], end: [] };

const getRowId = (row: StockRow) => row.variantId;

interface ActiveCell {
  viewKey: string;
  rowId: string;
  column: number;
}

interface StockGridProps {
  rows: StockRow[];
  view: StockView;
  isUpdating: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMoreError: Error | null;
  onLoadMore: () => Promise<LoadMoreResult>;
  onRestart: () => void;
  onSortChange: (sort: Pick<StockView, "sort" | "direction">) => void;
}

export function StockGrid({
  rows: data,
  view,
  isUpdating,
  hasMore,
  isLoadingMore,
  loadMoreError,
  onLoadMore,
  onRestart,
  onSortChange,
}: StockGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [columnSizing, updateWidths] = useColumnWidths();
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);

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

  const isActiveCurrent =
    activeCell !== null &&
    activeCell.viewKey === viewKey &&
    activeCell.rowId in rowsById;
  const active = isActiveCurrent
    ? { row: rowsById[activeCell.rowId].index, column: activeCell.column }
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

  function activate(row: number, column: number) {
    const rowId = rows[row].id;
    setActiveCell((current) =>
      current?.viewKey === viewKey &&
      current.rowId === rowId &&
      current.column === column
        ? current
        : { viewKey, rowId, column },
    );
  }

  function handleFocus(event: FocusEvent<HTMLTableSectionElement>) {
    const cell = event.target.closest<HTMLTableCellElement>("th, td");
    const row = cell?.closest("tr")?.dataset.index;
    if (cell && row !== undefined) activate(Number(row), cell.cellIndex);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTableSectionElement>) {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const visibleHeight = scroller.clientHeight - ROW_HEIGHT;
    const next = moveCell(active, event, {
      rows: rows.length,
      columns: columns.length,
      pageRows: Math.max(1, Math.floor(visibleHeight / ROW_HEIGHT) - 1),
    });
    if (!next) return;

    event.preventDefault();
    const body = event.currentTarget;
    // The target row may not be in the page yet, and only a rendered cell can take focus.
    flushSync(() => activate(next.row, next.column));
    const cell = body.querySelector<HTMLTableRowElement>(
      `tr[data-index="${next.row}"]`,
    )?.cells[next.column];
    const { scrollLeft } = scroller;
    cell?.focus({ preventScroll: true });
    cell?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // The frozen column is always in view, but the browser scrolls sideways to its original place.
    if (columns[next.column].getIsPinned()) scroller.scrollLeft = scrollLeft;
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
        aria-readonly="true"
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
          onKeyDown={handleKeyDown}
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
    </div>
  );
}

interface GridRowProps {
  row: StockTableRow;
  index: number;
  activeColumn: number | null;
}

const GridRow = memo(function GridRow({
  row,
  index,
  activeColumn,
}: GridRowProps) {
  return (
    <tr data-index={index} aria-rowindex={index + 2} className="group">
      {row.getAllCells().map((cell, column) => {
        const frozen = cell.column.getIsPinned() !== false;
        const Cell = frozen ? "th" : "td";
        return (
          <Cell
            key={cell.id}
            scope={frozen ? "row" : undefined}
            tabIndex={column === activeColumn ? 0 : -1}
            style={{ height: ROW_HEIGHT }}
            className={cn(
              "truncate border-b bg-background px-3 py-0 text-left font-normal tabular-nums outline-foreground group-hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2",
              cell.column.columnDef.meta?.numeric && "text-right",
              frozen && "sticky left-0 z-10 border-r font-medium",
            )}
          >
            <FlexRender cell={cell} />
          </Cell>
        );
      })}
    </tr>
  );
});
