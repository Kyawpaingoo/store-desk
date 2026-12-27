import { formatCount } from "@/components/format";
import type { SyncProgress } from "@/modules/sync/sync-progress";

export const RETRY_TEXT =
  "StockDesk lost contact with the import and is trying again. You do not need to do anything.";

const PHASE_TEXT = {
  starting: "Asking Shopify for the catalogue",
  waiting_for_shopify: "Waiting for Shopify to prepare the file",
  saving: "Saving products and stock levels",
};

export function phaseText({ phase }: SyncProgress) {
  return PHASE_TEXT[phase ?? "starting"];
}

export function rowsText(count: number) {
  return `${formatCount(count)} ${count === 1 ? "row" : "rows"}`;
}

/** Leaves out the row count while running, so a screen reader does not speak on every poll. */
export function importAnnouncement(run: SyncProgress, isRetrying: boolean) {
  switch (run.status) {
    case "running":
      return [
        `Import running. ${phaseText(run)}.`,
        run.message,
        isRetrying && RETRY_TEXT,
      ]
        .filter(Boolean)
        .join(" ");
    case "succeeded":
      return `The last import succeeded. ${rowsText(run.rowsChanged)} changed.`;
    case "failed":
      return ["The last import failed.", run.message].filter(Boolean).join(" ");
  }
}
