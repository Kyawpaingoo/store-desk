import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { nextRequestDelay } from "@/components/batches/batch-progress";
import { requestJson } from "@/components/request";
import type { StockBatchView } from "@/modules/stock-batches/stock-batch";
import { useDropOldStock } from "./use-drop-old-stock";

/** Shows a batch and, while it has lines to send, asks the server to send the next ones. */
export function useStockBatch(initial: StockBatchView) {
  const client = useQueryClient();
  const dropOldStock = useDropOldStock();
  const queryKey = ["stock-batch", initial.id];
  const url = `/api/stock-batches/${initial.id}`;

  const query = useQuery({
    queryKey,
    // Without the abort signal, a call outlives this component. Mounting again then joins that
    // call instead of sending a second one.
    queryFn: async () => {
      const known = client.getQueryData<StockBatchView>(queryKey) ?? initial;
      const wasProcessing = known.status === "processing";
      const batch =
        wasProcessing && known.canProcess
          ? await requestJson<StockBatchView>(`${url}/process`, {
              method: "POST",
            })
          : await requestJson<StockBatchView>(url);
      if (wasProcessing && batch.status === "completed") dropOldStock();
      return batch;
    },
    initialData: initial,
    networkMode: "always",
    retry: false,
    refetchInterval: ({ state }) => nextRequestDelay(state),
    refetchIntervalInBackground: true,
  });

  const retry = useMutation<StockBatchView, Error, string | null>({
    mutationFn: (lineId) =>
      requestJson(
        lineId ? `/api/stock-batch-lines/${lineId}/retry` : `${url}/retry`,
        { method: "POST" },
      ),
    networkMode: "always",
    // A check that is still running would bring back the state from before the retry.
    onMutate: () => client.cancelQueries({ queryKey }),
    onSuccess: (batch) => client.setQueryData(queryKey, batch),
  });

  return { query, retry };
}
