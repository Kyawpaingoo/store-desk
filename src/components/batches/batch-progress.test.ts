import { expect, test } from "vitest";
import { NETWORK_ERROR, RequestError } from "@/components/request";
import type {
  StockBatchLineView,
  StockBatchView,
} from "@/modules/stock-batches/stock-batch";
import { countLines, nextRequestDelay, resultText } from "./batch-progress";

const batch = (
  statuses: StockBatchLineView["status"][],
  change: Partial<StockBatchView> = {},
) =>
  ({
    status: "processing",
    canProcess: true,
    lines: statuses.map((status) => ({ status })),
    ...change,
  }) as StockBatchView;

const delay = (data: StockBatchView, error: Error | null = null) =>
  nextRequestDelay({ data, error, fetchStatus: "idle" });

test("the next lines are sent at once, and other tabs are waited for", () => {
  expect(delay(batch(["applied", "pending"]))).toBe(1);
  expect(delay(batch(["applied", "sending"]))).toBe(3_000);
  expect(delay(batch(["pending"], { canProcess: false }))).toBe(3_000);
  expect(delay(batch(["applied"], { status: "completed" }))).toBe(false);
});

test("only a temporary error is tried again", () => {
  const waiting = batch(["pending"]);
  expect(delay(waiting, new RequestError(0, NETWORK_ERROR))).toBe(15_000);
  expect(delay(waiting, new RequestError(401, "UNAUTHENTICATED"))).toBe(false);
  expect(delay(waiting, new RequestError(503, "SHOPIFY_NOT_CONNECTED"))).toBe(
    false,
  );
});

test("the result names every outcome", () => {
  const counts = countLines(batch(["applied", "failed", "applied"]).lines);
  expect(resultText(counts)).toBe("2 saved in Shopify, 1 failed");
});
