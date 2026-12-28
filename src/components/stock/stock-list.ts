import { queryOptions } from "@tanstack/react-query";
import { isTemporaryError, requestJson } from "@/components/request";
import type { StockPage, StockRow } from "@/modules/stock/stock-query";
import { stockViewParams, type StockView } from "./stock-view";

export const STOCK_LIST_KEY = "stock";

/** The whole list. The grid shows it in pages, and edits and pastes can reach every row. */
export function stockListOptions(view: StockView) {
  return queryOptions({
    queryKey: [STOCK_LIST_KEY, view] as const,
    queryFn: ({ signal }) => fetchStock(view, signal),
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

/** The server answers in parts of 200 rows. */
export async function loadAllStock(
  loadPart: (cursor: string | undefined) => Promise<StockPage>,
): Promise<StockRow[]> {
  // Rows can move between parts while the list loads, so one variant can arrive twice.
  const rows = new Map<string, StockRow>();
  let cursor: string | undefined;
  do {
    const part = await loadPart(cursor);
    for (const row of part.rows) rows.set(row.variantId, row);
    cursor = part.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return [...rows.values()];
}

export function fetchLocationStock(location: string) {
  return fetchStock({
    location,
    search: "",
    sort: "product",
    direction: "asc",
  });
}

function fetchStock(view: StockView, signal?: AbortSignal) {
  return loadAllStock((cursor) => {
    const params = stockViewParams(view);
    if (cursor !== undefined) params.set("cursor", cursor);
    return requestJson(`/api/stock?${params}`, { signal });
  });
}
