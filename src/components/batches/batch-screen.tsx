"use client";

import Link from "next/link";
import { useRef } from "react";
import { DateTime } from "@/components/date-time";
import { formatCount } from "@/components/format";
import { canRetry } from "@/components/request";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useStockBatch } from "@/hooks/use-stock-batch";
import type { StockBatchView } from "@/modules/stock-batches/stock-batch";
import { BatchError } from "./batch-error";
import {
  countLines,
  describeBatchError,
  resultText,
  waitingLines,
} from "./batch-progress";
import { BatchTable } from "./batch-table";
import { ConflictList } from "./conflict-list";

export function BatchScreen({ initial }: { initial: StockBatchView }) {
  const sectionRef = useRef<HTMLElement>(null);
  const { query, retry, resolve } = useStockBatch(initial);
  const batch = query.data;
  const { lines, canProcess } = batch;

  const counts = countLines(lines);
  const done = lines.length - waitingLines(counts);
  const isProcessing = batch.status === "processing";
  const { failed = 0 } = counts;
  const conflicts = lines.filter(({ status }) => status === "conflict");
  const canRetryLines = canProcess && !isProcessing && !retry.isPending;
  const hasStopped =
    isProcessing &&
    query.error !== null &&
    !canRetry(query.error) &&
    !query.isFetching;

  function retryLines(lineId: string | null) {
    // The pressed button is about to disappear.
    sectionRef.current?.focus();
    retry.mutate(lineId);
  }

  function resolveLine(lineId: string, quantity: number | null) {
    if (resolve.isPending) return;
    // The pressed button is about to disappear.
    sectionRef.current?.focus();
    resolve.mutate({ lineId, quantity });
  }

  return (
    <section
      ref={sectionRef}
      aria-label="Save progress"
      tabIndex={-1}
      className="flex flex-col gap-4 text-sm outline-offset-4 outline-foreground focus-visible:outline-2"
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1 text-muted-foreground">
          <p>
            Saved <DateTime iso={batch.createdAt} /> by {batch.createdBy}
          </p>
          {batch.note && <p>Note: {batch.note}</p>}
        </div>
        <Button variant="outline" className="ml-auto" asChild>
          <Link href="/">Back to stock</Link>
        </Button>
      </div>

      <div className="flex max-w-xl flex-col gap-1.5">
        <p role="status" className="font-medium tabular-nums">
          {isProcessing
            ? `Saving to Shopify: ${formatCount(done)} of ${formatCount(lines.length)} done`
            : `Finished: ${resultText(counts)}`}
        </p>
        {isProcessing && (
          <>
            <Progress
              aria-label="Save progress"
              value={done}
              max={lines.length}
              getValueLabel={(value, max) =>
                `${formatCount(value)} of ${formatCount(max)} lines`
              }
            />
            <p className="text-muted-foreground">
              {canProcess
                ? "If you close this page, the save pauses. Open it again under Saves to continue."
                : "Only the person who saved this, or a manager, can continue it. This page shows their progress."}
            </p>
          </>
        )}
        {isProcessing && query.error && !hasStopped && (
          <p>StockDesk could not continue. It tries again in a few seconds.</p>
        )}
      </div>

      {hasStopped && query.error && (
        <BatchError
          message={describeBatchError(query.error, "The save stopped")}
          onRetry={() => void query.refetch()}
        />
      )}
      {retry.error && (
        <BatchError
          message={describeBatchError(retry.error, "Could not retry")}
        />
      )}
      {resolve.error && (
        <BatchError
          message={describeBatchError(
            resolve.error,
            "Could not confirm your choice",
          )}
        />
      )}
      {!isProcessing && canProcess && conflicts.length > 0 && (
        <ConflictList
          lines={conflicts}
          isBusy={resolve.isPending}
          onResolve={resolveLine}
        />
      )}
      {canRetryLines && failed > 1 && (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => retryLines(null)}
        >
          Retry all {formatCount(failed)} failed lines
        </Button>
      )}

      <BatchTable lines={lines} onRetry={canRetryLines ? retryLines : null} />
    </section>
  );
}
