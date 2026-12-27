"use client";

import { useMemo, useRef } from "react";
import { formatCount } from "@/components/format";
import { Message } from "@/components/message";
import { editedRowsAt, filterAndSort } from "./edited-rows";
import { isRefused } from "./stock-check";
import { useStockEdits, useStockEditsDispatch } from "./stock-edits-provider";
import { useStockCheckError } from "@/hooks/use-stock-check";
import { StockGrid } from "./stock-grid";
import { StockListHeader } from "./stock-list-header";
import { SECTION_CLASS, type StockListProps } from "./stock-list-section";
import { StockRefusal } from "./stock-refusal";

/** Every edited row of the location. The rows come from the edits, not from the loaded pages. */
export function EditedStockList({ view, onSortChange }: StockListProps) {
  const listRef = useRef<HTMLElement>(null);
  const { edits } = useStockEdits();
  const dispatch = useStockEditsDispatch();
  const checkError = useStockCheckError();

  const { location, search, maxQuantity, sort, direction } = view;
  const edited = useMemo(
    () => editedRowsAt(edits, location),
    [edits, location],
  );
  // The table needs the same array until something changes.
  const rows = useMemo(
    () =>
      filterAndSort(edited, { location, search, maxQuantity, sort, direction }),
    [edited, location, search, maxQuantity, sort, direction],
  );

  const total = `${formatCount(edited.length)} edited ${edited.length === 1 ? "row" : "rows"}`;
  const focusList = () => listRef.current?.focus();

  return (
    <section
      ref={listRef}
      aria-label="Stock list"
      tabIndex={-1}
      className={SECTION_CLASS}
    >
      <StockListHeader
        status={
          rows.length === edited.length
            ? total
            : `${formatCount(rows.length)} of ${total} match the filters`
        }
        onDiscarded={focusList}
      />
      {checkError && isRefused(checkError) && (
        <StockRefusal error={checkError} />
      )}
      {rows.length > 0 ? (
        <StockGrid
          rows={rows}
          view={view}
          isUpdating={false}
          hasMore={false}
          isLoadingMore={false}
          loadMoreError={null}
          onLoadMore={async () => ({ hasNextPage: false, error: null })}
          onLoadRows={async () => ({ rows, hasFailed: false })}
          onRestart={() => {}}
          onSortChange={onSortChange}
          onEdit={(cells) =>
            dispatch({ type: "set", locationId: location, cells })
          }
          onEmptied={focusList}
        />
      ) : edited.length > 0 ? (
        <Message
          title="No edited row matches these filters"
          text="Change the search or the quantity, or clear the filters."
        />
      ) : (
        <Message
          title="No edited rows at this location"
          text="Clear “Edited rows only” to see all stock. Rows you edit then appear here."
        />
      )}
    </section>
  );
}
