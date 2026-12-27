import type { FetchStatus } from "@tanstack/react-query";
import {
  isTemporaryError,
  NETWORK_ERROR,
  RequestError,
} from "@/components/request";
import type { SyncProgress } from "@/modules/sync/sync-progress";

const POLL_MS = 3_000;
const RETRY_SECONDS = 15;
const PHASES = ["starting", "waiting_for_shopify", "saving"] as const;

/** Positive when `a` is further than `b`. */
function compareRuns(a: SyncProgress | null, b: SyncProgress | null) {
  if (!a || !b) return Number(Boolean(a)) - Number(Boolean(b));
  if (a.id !== b.id) {
    if (a.startedAt === b.startedAt) return a.id > b.id ? 1 : -1;
    return a.startedAt > b.startedAt ? 1 : -1;
  }
  return progressRank(a) - progressRank(b) || a.rowsRead - b.rowsRead;
}

function progressRank({ phase }: SyncProgress) {
  return phase === null ? PHASES.length : PHASES.indexOf(phase);
}

/**
 * Answers can arrive out of order. An answer is overtaken when another one arrived after its
 * request was sent, so with equal progress its message may be the older one.
 */
export function newestRun(
  known: SyncProgress | null,
  incoming: SyncProgress | null,
  isOvertaken: boolean,
) {
  const difference = compareRuns(incoming, known);
  return difference > 0 || (difference === 0 && !isOvertaken)
    ? incoming
    : known;
}

export function isRunning(run: SyncProgress | null | undefined) {
  return run?.status === "running";
}

export function hasNewlyEnded(
  known: SyncProgress | null,
  run: SyncProgress | null,
) {
  if (!run || isRunning(run)) return false;
  return known?.id !== run.id || isRunning(known);
}

/** False when calling again cannot help until the user or the setup changes something. */
export function canRetry(error: Error) {
  if (!(error instanceof RequestError)) return false;
  if (error.code === "SHOPIFY_NOT_CONNECTED") return false;
  return isTemporaryError(error) || error.status === 429;
}

export interface ProcessResult {
  /** Null when the run has ended. */
  waitSeconds: number | null;
  /** The progress when the last call failed. Null when it succeeded. */
  failedAt: SyncProgress | null;
}

export function resultAfterFailure(failedAt: SyncProgress | null): ProcessResult {
  return { waitSeconds: RETRY_SECONDS, failedAt };
}

interface ProcessState {
  data: ProcessResult | undefined;
  error: Error | null;
  fetchStatus: FetchStatus;
}

export function nextCallDelay({ data, error, fetchStatus }: ProcessState) {
  if (fetchStatus !== "idle" || error || !data) return false;
  if (data.waitSeconds === null) return false;
  // TanStack Query treats 0 as "never".
  return Math.max(1, data.waitSeconds * 1000);
}

/** True after a failed call, until the import is seen to move again. */
export function isRetrying(
  result: ProcessResult | undefined,
  run: SyncProgress,
) {
  const failedAt = result?.failedAt;
  return failedAt ? compareRuns(run, failedAt) <= 0 : false;
}

export function pollDelay(
  run: SyncProgress | null | undefined,
  hasStopped: boolean,
) {
  return isRunning(run) && !hasStopped ? POLL_MS : false;
}

export interface ImportErrorMessage {
  title: string;
  text: string;
  action: "retry" | "reload" | "signIn" | "none";
}

export function describeImportError(
  error: Error,
  fallbackTitle: string,
): ImportErrorMessage {
  const { status, code } =
    error instanceof RequestError ? error : { status: 500, code: "UNKNOWN" };

  if (status === 401) {
    return {
      title: "Your session has ended",
      text: "Sign in again, then open Settings. A running import carries on from where it stopped.",
      action: "signIn",
    };
  }
  if (code === "INVALID_ORIGIN") {
    return {
      title: "This address cannot run imports",
      text: "Open StockDesk at its usual address and try again.",
      action: "none",
    };
  }
  if (status === 403) {
    return {
      title: "Only managers can import",
      text: "Your account no longer has manager access. Ask a manager to run the import.",
      action: "none",
    };
  }
  if (status === 404) {
    return {
      title: "This import no longer exists",
      text: "Reload the page to see the latest import.",
      action: "reload",
    };
  }
  if (code === "SHOPIFY_NOT_CONNECTED") {
    return {
      title: "Shopify is not set up",
      text: "StockDesk has no Shopify store details yet. Ask the person who installed StockDesk to add them, then try again.",
      action: "retry",
    };
  }
  if (code === NETWORK_ERROR) {
    return {
      title: "Could not reach StockDesk",
      text: "Check your connection, then try again.",
      action: "retry",
    };
  }
  return {
    title: fallbackTitle,
    text: "Something went wrong on the server. Try again in a moment.",
    action: "retry",
  };
}
