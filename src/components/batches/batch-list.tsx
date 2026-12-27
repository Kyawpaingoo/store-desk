import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { formatCount } from "@/components/format";
import { Message } from "@/components/message";
import type { StockBatchSummary } from "@/modules/stock-batches/stock-batch";
import { resultText, totalLines, waitingLines } from "./batch-progress";

export function BatchList({ batches }: { batches: StockBatchSummary[] }) {
  if (batches.length === 0) {
    return (
      <Message
        title="Nothing saved yet"
        text="Every save to Shopify appears here, with the result of each line."
      />
    );
  }

  return (
    <ul className="flex flex-col divide-y rounded-lg border text-sm">
      {batches.map((batch) => {
        const total = totalLines(batch.counts);
        return (
          <li
            key={batch.id}
            className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-3 py-2"
          >
            <Link
              href={`/batches/${batch.id}`}
              className="font-medium underline-offset-4 hover:underline"
            >
              {formatCount(total)} {total === 1 ? "change" : "changes"},{" "}
              <DateTime iso={batch.createdAt} />
            </Link>
            <span className="text-muted-foreground">{batch.createdBy}</span>
            {batch.note && (
              <span className="text-muted-foreground">{batch.note}</span>
            )}
            <span className="ml-auto tabular-nums">
              {batch.status === "processing"
                ? `Not finished: ${formatCount(waitingLines(batch.counts))} to send`
                : resultText(batch.counts)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
