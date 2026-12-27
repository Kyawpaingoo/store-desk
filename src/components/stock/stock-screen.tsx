"use client";

import {
  useInfiniteQuery,
  useQueryClient,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import type { StockLocation, StockRow } from "@/modules/stock/stock-query";
import { StockActionButton } from "./stock-action-button";
import { describeStockError, LOCATION_NOT_FOUND } from "./stock-error";
import { StockFilters } from "./stock-filters";
import { formatCount } from "./stock-format";
import { StockGrid } from "./stock-grid";
import { stockListOptions } from "./stock-list";
import { StockMessage } from "./stock-message";
import { StockGridSkeleton } from "./stock-skeleton";
import {
  hasStockFilters,
  readStockView,
  stockViewParams,
  type StockView,
} from "./stock-view";

export function StockScreen({ locations }: { locations: StockLocation[] }) {
  const searchParams = useSearchParams();
  const view = readStockView((name) => searchParams.get(name), locations);

  function changeView(change: Partial<StockView>, history: "push" | "replace") {
    // The address is current even when React has not rendered the last change yet.
    const address = new URLSearchParams(window.location.search);
    const current = readStockView((name) => address.get(name), locations);
    const params = stockViewParams({ ...current, ...change }).toString();
    if (params === stockViewParams(current).toString()) return;

    if (history === "push") window.history.pushState(null, "", `?${params}`);
    else window.history.replaceState(null, "", `?${params}`);
  }

  if (locations.length === 0) return <NoStockYet />;

  return (
    <>
      <StockFilters
        view={view}
        locations={locations}
        onLocationChange={(location) => changeView({ location }, "push")}
        onFilterChange={(change) => changeView(change, "replace")}
      />
      {locations.some(({ id }) => id === view.location) ? (
        <StockList
          view={view}
          onSortChange={(sort) => changeView(sort, "push")}
        />
      ) : (
        <StockMessage {...messageProps(LOCATION_NOT_FOUND)} isError />
      )}
    </>
  );
}

interface StockListProps {
  view: StockView;
  onSortChange: (sort: Pick<StockView, "sort" | "direction">) => void;
}

function StockList({ view, onSortChange }: StockListProps) {
  const queryClient = useQueryClient();
  const listRef = useRef<HTMLElement>(null);
  const options = stockListOptions(view);
  const list = useInfiniteQuery(options);

  const rowCount = list.data?.length ?? 0;

  // The pressed button disappears while the list loads, so the focus moves to the list first.
  function retry() {
    listRef.current?.focus();
    void list.refetch();
  }

  function restart() {
    listRef.current?.focus();
    void queryClient.resetQueries({ queryKey: options.queryKey, exact: true });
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
      className="flex min-h-72 flex-col gap-3 outline-offset-4 outline-foreground focus-visible:outline-2"
    >
      <p
        role="status"
        className="min-h-5 text-sm text-muted-foreground tabular-nums"
      >
        {statusText()}
      </p>
      <StockListContent
        list={list}
        view={view}
        onRetry={retry}
        onRestart={restart}
        onSortChange={onSortChange}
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
}

function StockListContent({
  list,
  view,
  onRetry,
  onRestart,
  onSortChange,
}: StockListContentProps) {
  if (list.isPending || isOldEmptyResult(list)) return <StockGridSkeleton />;

  if (list.data === undefined) {
    const message = describeStockError(list.error);
    return (
      <StockMessage {...messageProps(message)} isError>
        <StockActionButton
          action={message.action}
          onLoad={onRetry}
          onRestart={onRestart}
        />
      </StockMessage>
    );
  }

  if (list.data.length === 0) {
    return hasStockFilters(view) ? (
      <StockMessage
        title="No stock matches these filters"
        text="Change the search or the quantity, or clear the filters."
      />
    ) : (
      <NoStockYet />
    );
  }

  return (
    <StockGrid
      rows={list.data}
      view={view}
      isUpdating={list.isPlaceholderData}
      hasMore={list.hasNextPage}
      isLoadingMore={list.isFetchingNextPage}
      loadMoreError={list.isFetchNextPageError ? list.error : null}
      onLoadMore={() => list.fetchNextPage({ cancelRefetch: false })}
      onRestart={onRestart}
      onSortChange={onSortChange}
    />
  );
}

function NoStockYet() {
  return (
    <StockMessage
      title="No stock imported yet"
      text="Products and stock levels appear here after the first import from Shopify."
    />
  );
}

function messageProps({ title, text }: { title: string; text: string }) {
  return { title, text };
}
