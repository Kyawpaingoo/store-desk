import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import type { KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import type { SortDirection } from "@/modules/stock/stock-query";

const WIDTH_STEP = 10;

interface StockHeaderCellProps {
  title: string;
  numeric: boolean;
  frozen: boolean;
  /** On a phone it has a fixed width and stays at its edge. */
  pinnedOnPhone?: boolean;
  resizable?: boolean;
  /** Null when the column cannot be sorted. */
  sorted: SortDirection | false | null;
  onSort: () => void;
  width: number;
  minWidth: number;
  maxWidth: number;
  onDragStart: (event: unknown) => void;
  onWidthChange: (width: number) => void;
}

const SORT_ICONS = { asc: ArrowUpIcon, desc: ArrowDownIcon };
const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

export function StockHeaderCell({
  title,
  numeric,
  frozen,
  pinnedOnPhone = false,
  resizable = true,
  sorted,
  onSort,
  width,
  minWidth,
  maxWidth,
  onDragStart,
  onWidthChange,
}: StockHeaderCellProps) {
  const SortIcon = sorted ? SORT_ICONS[sorted] : ChevronsUpDownIcon;

  function handleKeyDown(event: KeyboardEvent) {
    const next = {
      ArrowLeft: width - WIDTH_STEP,
      ArrowRight: width + WIDTH_STEP,
      Home: minWidth,
      End: maxWidth,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onWidthChange(next);
  }

  return (
    <th
      scope="col"
      aria-label={title}
      aria-sort={
        sorted === null ? undefined : sorted ? ARIA_SORT[sorted] : "none"
      }
      className={cn(
        "sticky top-0 z-20 h-9 border-b bg-muted p-0 text-left font-medium",
        frozen && "left-0 z-30 border-r",
        pinnedOnPhone && !frozen && "max-sm:right-0 max-sm:border-l",
      )}
    >
      {sorted === null ? (
        <span className={cn("block truncate px-3", numeric && "text-right")}>
          {title}
        </span>
      ) : (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            "flex h-full w-full items-center gap-1 px-3 outline-foreground focus-visible:outline-2 focus-visible:-outline-offset-2",
            numeric && "justify-end",
          )}
        >
          <span className="truncate">{title}</span>
          <SortIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0",
              !sorted && "text-muted-foreground",
            )}
          />
        </button>
      )}
      {resizable && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`${title} column width`}
          aria-valuenow={width}
          aria-valuemin={minWidth}
          aria-valuemax={maxWidth}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onMouseDown={onDragStart}
          onTouchStart={onDragStart}
          className={cn(
            "absolute inset-y-0 right-0 w-2 cursor-col-resize touch-none outline-foreground select-none after:absolute after:inset-y-2 after:right-0 after:w-px after:bg-foreground/25 hover:after:inset-y-0 hover:after:w-0.5 hover:after:bg-foreground focus-visible:outline-2 focus-visible:-outline-offset-2",
            pinnedOnPhone && "max-sm:hidden",
          )}
        />
      )}
    </th>
  );
}
