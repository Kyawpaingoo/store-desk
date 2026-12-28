import type { FetchStatus } from "@tanstack/react-query";
import { formatCount } from "@/components/format";
import {
  canRetry,
  NETWORK_ERROR,
  RequestError,
} from "@/components/request";
import type { StockBatchLineStatus } from "@/db/generated/enums";
import type {
  StockBatchSummary,
  StockBatchView,
} from "@/modules/stock-batches/stock-batch";

const WAIT_MS = 3_000;
const RETRY_MS = 15_000;

type Counts = StockBatchSummary["counts"];

export function countLines(lines: StockBatchView["lines"]): Counts {
  const counts: Counts = {};
  for (const { status } of lines) counts[status] = (counts[status] ?? 0) + 1;
  return counts;
}

export function totalLines(counts: Counts) {
  return Object.values(counts).reduce((total, count) => total + count, 0);
}

export function waitingLines({ pending = 0, sending = 0 }: Counts) {
  return pending + sending;
}

interface BatchQueryState {
  data: StockBatchView | undefined;
  error: Error | null;
  fetchStatus: FetchStatus;
}

export function nextRequestDelay({ data, error, fetchStatus }: BatchQueryState) {
  if (fetchStatus !== "idle" || data?.status !== "processing") return false;
  if (error) return canRetry(error) ? RETRY_MS : false;
  const canSendMore =
    data.canProcess && data.lines.some(({ status }) => status === "pending");
  // TanStack Query treats 0 as "never". Another tab may hold the lines that are being sent.
  return canSendMore ? 1 : WAIT_MS;
}

const RESULTS: [StockBatchLineStatus, string][] = [
  ["applied", "saved in Shopify"],
  ["conflict", "in conflict"],
  ["failed", "failed"],
  ["resolved", "resolved"],
];

/** For example "3 saved in Shopify, 1 in conflict". */
export function resultText(counts: Counts) {
  const parts = RESULTS.flatMap(([status, label]) => {
    const count = counts[status];
    return count ? `${formatCount(count)} ${label}` : [];
  });
  return parts.join(", ") || "Nothing sent yet";
}

export interface BatchErrorMessage {
  title: string;
  text: string;
  needsSignIn: boolean;
}

export function describeBatchError(
  error: Error,
  title: string,
): BatchErrorMessage {
  const { status, code } =
    error instanceof RequestError ? error : { status: 500, code: "UNKNOWN" };

  if (status === 401) {
    return {
      title: "Your session has ended",
      text: "Sign in again in a new tab, then come back here and try again.",
      needsSignIn: true,
    };
  }
  return { title, text: errorText(status, code), needsSignIn: false };
}

function errorText(status: number, code: string) {
  if (code === "LINES_NOT_SAVABLE") {
    return "A variant was deleted in Shopify, or is no longer tracked or stocked there, so its number cannot be changed.";
  }
  if (code === "NOT_IN_CONFLICT") {
    return "Somebody has already resolved this conflict. The page now shows the result.";
  }
  if (code === "INVALID_ORIGIN") {
    return "Open StockDesk at its usual address and try again.";
  }
  if (code === "SHOPIFY_NOT_CONNECTED") {
    return "StockDesk has no Shopify store details yet. Ask the person who installed StockDesk to add them.";
  }
  if (code === NETWORK_ERROR) {
    return "Could not reach StockDesk. Check your connection, then try again.";
  }
  if (status === 403) {
    return "Only the person who saved this, or a manager, can continue it.";
  }
  if (status === 404) return "This save no longer exists.";
  return "Something went wrong on the server. Try again in a moment.";
}
