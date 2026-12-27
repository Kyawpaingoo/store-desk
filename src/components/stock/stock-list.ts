import { infiniteQueryOptions } from "@tanstack/react-query";
import { isTemporaryError, requestJson } from "@/components/request";
import type { StockPage, StockRow } from "@/modules/stock/stock-query";
import { stockViewParams, type StockView } from "./stock-view";

export const STOCK_LIST_KEY = "stock";

export function stockListOptions(view: StockView) {
  return infiniteQueryOptions({
    queryKey: [STOCK_LIST_KEY, view] as const,
    queryFn: ({ pageParam, signal }) => fetchStockPage(view, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page: StockPage) => page.nextCursor,
    select: ({ pages }) => joinPages(pages),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1].location === view.location
        ? previousData
        : undefined,
    // The 15-second check loads the list again.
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

export async function fetchAllStock(location: string): Promise<StockRow[]> {
  const view: StockView = {
    location,
    search: "",
    sort: "product",
    direction: "asc",
  };
  const pages: StockPage[] = [];
  let cursor: string | null = null;
  do {
    const page: StockPage = await fetchStockPage(view, cursor);
    pages.push(page);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return joinPages(pages);
}

function fetchStockPage(
  view: StockView,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<StockPage> {
  const params = stockViewParams(view);
  if (cursor !== null) params.set("cursor", cursor);
  return requestJson(`/api/stock?${params}`, { signal });
}
