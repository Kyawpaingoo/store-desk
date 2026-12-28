import type { SyncStatus, SyncType } from "@/db/generated/enums";

export interface SyncProgress {
  id: string;
  type: SyncType;
  status: SyncStatus;
  /** What a running sync is doing. Null when it has ended. */
  phase: "starting" | "waiting_for_shopify" | "saving" | null;
  /** ISO 8601 in UTC. */
  startedAt: string;
  finishedAt: string | null;
  /** Null when a scheduled job started it. */
  startedBy: string | null;
  rowsRead: number;
  /** Null until Shopify has finished its file. */
  rowCount: number | null;
  /** Rows that were added, changed or removed. */
  rowsChanged: number;
  /** Stock numbers that differed from Shopify, not counting new rows. */
  stockCorrected: number;
  /** Text for the user: why it failed or, while it is running, what it is waiting for. */
  message: string | null;
}

/** The answer of POST and GET /api/sync/import. */
export interface SyncAnswer {
  /** Null when no import was ever started. */
  run: SyncProgress | null;
}

/** The answer of POST /api/sync/runs/:id/process. */
export interface ProcessAnswer {
  run: SyncProgress;
  /** How long to wait before the next call. Null when the run has ended. */
  nextRequestInSeconds: number | null;
}
