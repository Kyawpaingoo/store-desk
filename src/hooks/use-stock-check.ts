"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore, type Dispatch } from "react";
import { checkInterval, checkStock } from "@/components/stock/stock-check";
import type {
  StockEdits,
  StockEditsAction,
} from "@/components/stock/stock-edits";

const CHECK_KEY = ["stock-check"];

/** One timer for the whole app, so the grid and the edits share their requests. */
export function useStockCheck(
  edits: StockEdits,
  dispatch: Dispatch<StockEditsAction>,
) {
  const client = useQueryClient();
  useQuery({
    queryKey: CHECK_KEY,
    queryFn: async () => {
      await checkStock(client, edits, dispatch);
      return true;
    },
    // The first page is new when it arrives, so the first check waits for the interval.
    initialData: true,
    staleTime: Infinity,
    networkMode: "always",
    retry: false,
    refetchInterval: ({ state }) => checkInterval(state.error),
    refetchOnWindowFocus: "always",
  });
}

/** Null after a check that worked. It does not observe the query, so it adds no second timer. */
export function useStockCheckError() {
  const client = useQueryClient();
  return useSyncExternalStore(
    (onChange) => client.getQueryCache().subscribe(onChange),
    () => client.getQueryState(CHECK_KEY)?.error ?? null,
    () => null,
  );
}

export function useCheckStockNow() {
  const client = useQueryClient();
  return () => {
    void client.refetchQueries(
      { queryKey: CHECK_KEY, exact: true },
      { cancelRefetch: false },
    );
  };
}
