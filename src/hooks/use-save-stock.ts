import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { requestJson } from "@/components/request";
import {
  toStockSave,
  type ReviewLine,
  type StockSave,
} from "@/components/review/review-lines";
import { useStockEditsDispatch } from "@/components/stock/stock-edits-provider";
import type { StockBatchView } from "@/modules/stock-batches/stock-batch";

const SAVE_KEY = ["stock-batch", "save"];

interface SaveRequest {
  save: StockSave;
  clientRequestId: string;
  sent: { key: string; toQuantity: number }[];
}

/** Creates the batch and opens its page, which sends the lines to Shopify. */
export function useSaveStock() {
  const client = useQueryClient();
  const router = useRouter();
  const dispatch = useStockEditsDispatch();
  const lastRequest = useRef({ content: "", id: "" });

  const mutation = useMutation<StockBatchView, Error, SaveRequest>({
    mutationKey: SAVE_KEY,
    mutationFn: ({ save, clientRequestId }) =>
      requestJson("/api/stock-batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...save, clientRequestId }),
      }),
    networkMode: "always",
    onSuccess: (batch, { sent }) => {
      router.push(`/batches/${batch.id}`);
      dispatch({ type: "saved", lines: sent });
      dispatch({ type: "setNote", note: "" });
    },
  });

  function saveStock(lines: ReviewLine[], note: string) {
    // A second click can arrive before React has rendered the first one.
    if (client.isMutating({ mutationKey: SAVE_KEY })) return;
    const save = toStockSave(lines, note);
    // The first answer can be lost. The same ID then finds the batch it created.
    const content = JSON.stringify(save);
    if (lastRequest.current.content !== content) {
      lastRequest.current = { content, id: crypto.randomUUID() };
    }
    mutation.mutate({
      save,
      clientRequestId: lastRequest.current.id,
      sent: lines.map(({ key, edit }) => ({
        key,
        toQuantity: edit.toQuantity,
      })),
    });
  }

  return { ...mutation, saveStock };
}
