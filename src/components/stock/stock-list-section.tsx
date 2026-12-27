"use client";

import {
  useInfiniteQuery,
  useQueryClient,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { useRef } from "react";
import { formatCount } from "@/components/format";
import { Message } from "@/components/message";
import type { LoadedRows } from "@/hooks/use-paste-column";
import type { StockRow } from "@/modules/stock/stock-query";
import { StockActionButton } from "./stock-action-button";
import { isRefused } from "./stock-check";
import { useStockEditsDispatch } from "./stock-edits-provider";
import { useStockCheckError } from "@/hooks/use-stock-check";
import { describeStockError } from "./stock-error";
import { StockGrid } from "./stock-grid";
import { StockListHeader } from "./stock-list-header";
import { stockListOptions } from "./stock-list";
import { StockRefusal } from "./stock-refusal";
import { StockGridSkeleton } from "./stock-skeleton";
import { hasStockFilters, type StockView } from "./stock-view";

export const SECTION_CLASS =
  "flex min-h-72 flex-col gap-3 outline-offset-4 outline-foreground focus-visible:outline-2";

export interface StockListProps {
  view: StockView;
  onSortChange: (sort: Pick<StockView, "sort" | "direction">) => void;
}

export function StockList({ view, onSortChange }: StockListProps) {
  const queryClient = useQueryClient();
  const listRef = useRef<HTMLElement>(null);
  const options = stockListOptions(view);
  const list = useInfiniteQuery(options);
  const checkError = useStockCheckError();

  const rowCount = list.data?.length ?? 0;
  const refusal = [checkError, list.error].find(isRefused);

  // The pressed button disappears while the list loads, so the focus moves to the list first.
  function retry() {
    listRef.current?.focus();
    void list.refetch();
  }

  function restart() {
    listRef.current?.focus();
    void queryClient.resetQueries({ queryKey: options.queryKey, exact: true });
  }

  async function loadRows(count: number): Promise<LoadedRows | null> {
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: options.queryKey, exact: true });
    let result: Pick<StockListResult, "data" | "hasNextPage" | "isError"> =
      list;
    while ((result.data?.length ?? 0) < count && result.hasNextPage) {
      result = await list.fetchNextPage({ cancelRefetch: false });
      if (!query?.isActive()) return null;
      if (result.isError) break;
    }
    return { rows: result.data ?? [], hasFailed: result.isError };
  }

  function statusText() {
    if (list.isPending || isOldEmptyResult(list)) return "Loading stock...";
    if (list.isPlaceholderData) return "Updating...";
    if (list.data === undefined) return "";
    const rows = `${formatCount(rowCount)} ${rowCount === 1 ? "row" : "rows"}`;
    return list.hasNextPage ? `${rows} loaded. Scroll for more.` : rows;
  }

  return (
    <section
      ref={listRef}
      aria-label="Stock list"
      tabIndex={-1}
      className={SECTION_CLASS}
    >
      <StockListHeader
        status={statusText()}
        onDiscarded={() => listRef.current?.focus()}
      />
      {refusal && list.data && <StockRefusal error={refusal} />}
      <StockListContent
        list={list}
        view={view}
        onRetry={retry}
        onRestart={restart}
        onLoadRows={loadRows}
        onSortChange={onSortChange}
        onEmptied={() => listRef.current?.focus()}
      />
    </section>
  );
}

type StockListResult = UseInfiniteQueryResult<StockRow[]>;

/** The last view had no rows. That says nothing about this view, which is still loading. */
function isOldEmptyResult({ isPlaceholderData, data }: StockListResult) {
  return isPlaceholderData && data?.length === 0;
}

interface StockListContentProps extends StockListProps {
  list: StockListResult;
  onRetry: () => void;
  onRestart: () => void;
  onLoadRows: (count: number) => Promise<LoadedRows | null>;
  onEmptied: () => void;
}

function StockListContent({
  list,
  view,
  onRetry,
  onRestart,
  onLoadRows,
  onSortChange,
  onEmptied,
}: StockListContentProps) {
  const dispatch = useStockEditsDispatch();

  if (list.isPending || isOldEmptyResult(list)) return <StockGridSkeleton />;

  if (list.data === undefined) {
    const { title, text, action } = describeStockError(list.error);
    return (
      <Message title={title} text={text} isError>
        <StockActionButton
          action={action}
          onLoad={onRetry}
          onRestart={onRestart}
        />
      </Message>
    );
  }

  const rows = list.data;
  if (rows.length === 0) {
    return hasStockFilters(view) ? (
      <Message
        title="No stock matches these filters"
        text="Change the search or the quantity, or clear the filters."
      />
    ) : (
      <NoStockYet />
    );
  }

  return (
    <StockGrid
      rows={rows}
      view={view}
      isUpdating={list.isPlaceholderData}
      hasMore={list.hasNextPage}
      isLoadingMore={list.isFetchingNextPage}
      loadMoreError={list.isFetchNextPageError ? list.error : null}
      onLoadMore={() => list.fetchNextPage({ cancelRefetch: false })}
      onLoadRows={onLoadRows}
      onRestart={onRestart}
      onSortChange={onSortChange}
      onEdit={(cells) =>
        dispatch({ type: "set", locationId: view.location, cells })
      }
      onEmptied={onEmptied}
    />
  );
}

export function NoStockYet() {
  return (
    <Message
      title="No stock imported yet"
      text="Products and stock levels appear here after the first import from Shopify."
    />
  );
}
