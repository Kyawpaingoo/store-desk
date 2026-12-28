import { formatCount } from "@/components/format";
import type { ActivityDetails } from "@/modules/activity/activity";

export const TYPE_TEXT: Record<ActivityDetails["type"], string> = {
  stock_applied: "Stock saved",
  stock_changed: "Changed in Shopify",
  stock_reconciled: "Corrected by an import",
  stock_conflict: "Conflict",
  conflict_resolved: "Conflict resolved",
  batch_saved: "Save started",
  import_completed: "Import finished",
  import_failed: "Import failed",
};

export function detailsText({ type, data }: ActivityDetails): string {
  switch (type) {
    case "stock_applied":
    case "stock_changed":
    case "stock_reconciled":
      return fromTo(data.fromQuantity, data.toQuantity);
    case "stock_conflict":
      return `${fromTo(data.fromQuantity, data.toQuantity)} was not saved, because Shopify had ${formatCount(data.shopifyQuantity)}`;
    case "conflict_resolved":
      return data.toQuantity === data.shopifyQuantity
        ? `Shopify's ${formatCount(data.shopifyQuantity)} was kept`
        : `${formatCount(data.toQuantity)} was chosen instead of Shopify's ${formatCount(data.shopifyQuantity)}`;
    case "batch_saved": {
      const lines = `${formatCount(data.lines)} ${data.lines === 1 ? "change" : "changes"}`;
      return data.note ? `${lines}. Note: ${data.note}` : lines;
    }
    case "import_completed":
      return `${formatCount(data.rowsRead)} rows read, ${formatCount(data.rowsChanged)} changed`;
    case "import_failed":
      return data.message;
  }
}

function fromTo(from: number, to: number) {
  return `${formatCount(from)} to ${formatCount(to)}`;
}
