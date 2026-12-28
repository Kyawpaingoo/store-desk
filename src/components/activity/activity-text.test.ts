import { expect, test } from "vitest";
import type { ActivityDetails } from "@/modules/activity/activity";
import { detailsText } from "./activity-text";

const ids = {
  locationId: "0b8f6c1e-3d0a-4b7e-9f57-5a5f2f1f0c01",
  batchId: "0b8f6c1e-3d0a-4b7e-9f57-5a5f2f1f0c02",
};

test.each<[ActivityDetails, string]>([
  [
    { type: "stock_applied", data: { ...ids, fromQuantity: -2, toQuantity: 1500 } },
    "-2 to 1,500",
  ],
  [
    {
      type: "stock_conflict",
      data: { ...ids, fromQuantity: 4, toQuantity: 9, shopifyQuantity: 7 },
    },
    "4 to 9 was not saved, because Shopify had 7",
  ],
  [
    { type: "conflict_resolved", data: { ...ids, toQuantity: 7, shopifyQuantity: 7 } },
    "Shopify's 7 was kept",
  ],
  [
    { type: "conflict_resolved", data: { ...ids, toQuantity: 9, shopifyQuantity: 7 } },
    "9 was chosen instead of Shopify's 7",
  ],
  [{ type: "batch_saved", data: { lines: 1, note: null } }, "1 change"],
  [
    { type: "batch_saved", data: { lines: 3, note: "Count" } },
    "3 changes. Note: Count",
  ],
  [
    { type: "import_completed", data: { rowsRead: 596, rowsChanged: 0 } },
    "596 rows read, 0 changed",
  ],
  [{ type: "batch_finished_with_conflicts", data: { conflicts: 1 } }, "1 conflict"],
  [{ type: "order_declined", data: { note: "Out of stock" } }, "Out of stock"],
  [{ type: "order_sent", data: { note: null } }, ""],
])("%j", (details, text) => {
  expect(detailsText(details)).toBe(text);
});
