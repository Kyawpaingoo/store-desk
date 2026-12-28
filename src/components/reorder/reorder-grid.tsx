"use client";

import {
  FlexRender,
  functionalUpdate,
  useTable,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { StockHeaderCell } from "@/components/stock/stock-header-cell";
import { StockPager } from "@/components/stock/stock-pager";
import { GRID_PAGE_SIZE } from "@/components/stock/stock-view";
import { variantName } from "@/components/suppliers/variant-text";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  reorderColumns,
  reorderFeatures,
  type ReorderTableRow,
} from "./reorder-columns";
import {
  needsSetup,
  quantityText,
  readOrderQuantity,
  type ReorderListRow,
  type ReorderSort,
  type ReorderView,
  type TypedQuantities,
} from "./reorder-list";
import { OpenOrders } from "./open-orders";
import { WhyButton } from "./why-button";

const ROW_HEIGHT = 36;
const PINNED = { start: ["sku"], end: [] };
const getRowId = ({ id }: ReorderListRow) => id;

interface ReorderGridProps {
  /** Every row that matches the filters, of which one page is shown. */
  rows: ReorderListRow[];
  view: ReorderView;
  /** From 1. It can be past the last page. */
  page: number;
  selected: ReadonlySet<string>;
  typed: TypedQuantities;
  salesSource: string;
  onPageChange: (page: number) => void;
  onSortChange: (sort: Pick<ReorderView, "sort" | "direction">) => void;
  onSelect: (id: string, isSelected: boolean) => void;
  onType: (id: string, text: string) => void;
}

export function ReorderGrid({
  rows: list,
  view,
  page: requestedPage,
  selected,
  typed,
  salesSource,
  onPageChange,
  onSortChange,
  onSelect,
  onType,
}: ReorderGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageCount = Math.max(1, Math.ceil(list.length / GRID_PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const pageStart = (page - 1) * GRID_PAGE_SIZE;
  // The table needs the same array until something changes.
  const data = useMemo(
    () => list.slice(pageStart, pageStart + GRID_PAGE_SIZE),
    [list, pageStart],
  );

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [page, view]);

  const sorting: SortingState = [
    { id: view.sort, desc: view.direction === "desc" },
  ];
  function changeSorting(updater: Updater<SortingState>) {
    const [next] = functionalUpdate(updater, sorting);
    onSortChange({
      sort: next.id as ReorderSort,
      direction: next.desc ? "desc" : "asc",
    });
  }

  const table = useTable({
    features: reorderFeatures,
    columns: reorderColumns,
    data,
    getRowId,
    initialState: { columnPinning: PINNED },
    state: { sorting },
    manualSorting: true,
    enableSortingRemoval: false,
    enableMultiSort: false,
    sortDescFirst: false,
    onSortingChange: changeSorting,
    columnResizeMode: "onChange",
  });
  const columns = table.getAllLeafColumns();

  return (
    <>
      <div
        ref={scrollRef}
        className="relative min-h-60 w-fit max-w-full flex-initial overflow-auto rounded-lg border"
        style={{
          scrollPaddingTop: ROW_HEIGHT,
          scrollPaddingInlineStart: columns[0].getSize(),
        }}
      >
        <table
          aria-label="Reorder"
          aria-rowcount={list.length + 1}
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
          <tbody onKeyDown={moveBetweenQuantities}>
            {table.getRowModel().rows.map((row, index) => (
              <GridRow
                key={row.id}
                row={row}
                rowIndex={pageStart + index + 2}
                isSelected={selected.has(row.id)}
                quantity={quantityText(row.original, typed)}
                salesSource={salesSource}
                onSelect={onSelect}
                onType={onType}
              />
            ))}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <StockPager
          label="Reorder pages"
          page={page}
          pageCount={pageCount}
          rowCount={list.length}
          onPageChange={onPageChange}
        />
      )}
    </>
  );
}

interface GridRowProps
  extends Pick<ReorderGridProps, "salesSource" | "onSelect" | "onType"> {
  row: ReorderTableRow;
  rowIndex: number;
  isSelected: boolean;
  quantity: string;
}

function GridRow({
  row,
  rowIndex,
  isSelected,
  quantity,
  salesSource,
  onSelect,
  onType,
}: GridRowProps) {
  const { original } = row;
  const { variant, calculation, openOrders } = original.row;
  const name = variantName(variant);
  const canOrder = !needsSetup(original);

  function content(columnId: string): ReactNode {
    if (columnId === "sku") {
      return (
        <span className="flex items-center gap-2">
          {canOrder ? (
            <Checkbox
              aria-label={`Select ${name}`}
              checked={isSelected}
              onCheckedChange={(checked) => onSelect(row.id, checked === true)}
            />
          ) : (
            <span className="size-4 shrink-0" />
          )}
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="line-clamp-2 text-xs/4 break-all whitespace-normal">
              {variant.sku || (
                <span className="text-muted-foreground">No SKU</span>
              )}
            </span>
            {openOrders.length > 0 && (
              <OpenOrders name={name} orders={openOrders} />
            )}
          </span>
        </span>
      );
    }
    if (columnId === "quantity") {
      return (
        canOrder && (
          <Input
            data-quantity
            inputMode="numeric"
            autoComplete="off"
            aria-label={`Quantity of ${name}`}
            // An empty field is only wrong when the row is going to be ordered.
            aria-invalid={
              (isSelected || quantity !== "") &&
              readOrderQuantity(quantity) === null
            }
            className="h-7 text-right tabular-nums"
            value={quantity}
            onChange={(event) => onType(row.id, event.target.value)}
          />
        )
      );
    }
    return null;
  }

  return (
    <tr
      aria-rowindex={rowIndex}
      className="group *:bg-background hover:*:bg-muted data-selected:*:bg-muted"
      data-selected={isSelected || undefined}
    >
      {row.getAllCells().map((cell) => {
        const frozen = cell.column.getIsPinned() !== false;
        const Cell = frozen ? "th" : "td";
        const { id } = cell.column;
        return (
          <Cell
            key={cell.id}
            scope={frozen ? "row" : undefined}
            style={{ height: ROW_HEIGHT }}
            className={cn(
              "truncate border-b px-3 py-0 text-left font-normal tabular-nums",
              cell.column.columnDef.meta?.numeric && "text-right",
              frozen && "sticky left-0 z-10 border-r font-medium",
              frozen && openOrders.length > 0 && "py-1",
              id === "quantity" && "px-1.5",
              id === "suggested" && "pr-1.5",
            )}
          >
            {id === "sku" || id === "quantity" ? (
              content(id)
            ) : (
              <FlexRender cell={cell} />
            )}
            {id === "suggested" && calculation.status === "calculated" && (
              <WhyButton
                variant={variant}
                calculation={calculation}
                source={salesSource}
              />
            )}
          </Cell>
        );
      })}
    </tr>
  );
}

/** Enter and the arrow keys go to the quantity in the next or the previous row. */
function moveBetweenQuantities(event: KeyboardEvent<HTMLElement>) {
  if (!(event.target instanceof HTMLInputElement)) return;
  const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step === undefined || !event.target.matches("[data-quantity]")) return;

  event.preventDefault();
  const inputs = [
    ...event.currentTarget.querySelectorAll<HTMLInputElement>("[data-quantity]"),
  ];
  const next = inputs[inputs.indexOf(event.target) + step];
  next?.focus();
  next?.select();
}
