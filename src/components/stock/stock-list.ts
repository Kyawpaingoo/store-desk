import { infiniteQueryOptions } from "@tanstack/react-query";
import { isTemporaryError, requestJson } from "@/components/request";
import type { StockPage, StockRow } from "@/modules/stock/stock-query";
import { stockViewParams, type StockView } from "./stock-view";

export function stockListOptions(view: StockView) {
  return infiniteQueryOptions({
    queryKey: ["stock", view] as const,
    queryFn: ({ pageParam, signal }) => fetchStockPage(view, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page: StockPage) => page.nextCursor,
    select: ({ pages }) => joinPages(pages),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1].location === view.location
        ? previousData
        : undefined,
    // A refetch loads every page again, one after another, so an old view is dropped instead.
    staleTime: Infinity,
    gcTime: 30_000,
    // The default waits silently while the browser is offline, with no error to show.
    networkMode: "always",
    retry: (failures, error) => failures < 2 && isTemporaryError(error),
  });
}

/** Rows can move between pages while the list loads, so one variant can arrive twice. */
export function joinPages(pages: StockPage[]): StockRow[] {
  const rows = pages.flatMap((page) => page.rows);
  return [...new Map(rows.map((row) => [row.variantId, row])).values()];
}

function fetchStockPage(
  view: StockView,
  cursor: string | null,
  signal: AbortSignal,
): Promise<StockPage> {
  const params = stockViewParams(view);
  if (cursor !== null) params.set("cursor", cursor);
  return requestJson(`/api/stock?${params}`, { signal });
}
