import { describe, expect, test } from "vitest";
import { canRetry, NETWORK_ERROR, RequestError } from "@/components/request";
import type { SyncProgress } from "@/modules/sync/sync-progress";
import {
  describeImportError,
  hasNewlyEnded,
  isRetrying,
  newestRun,
  nextCallDelay,
  pollDelay,
  resultAfterFailure,
} from "./import-run";

function run(change: Partial<SyncProgress> = {}): SyncProgress {
  return {
    id: "b",
    type: "import",
    status: "running",
    phase: "saving",
    startedAt: "2026-12-27T10:00:00.000Z",
    finishedAt: null,
    startedBy: "Mia Manager",
    rowsRead: 500,
    rowCount: 2000,
    rowsChanged: 10,
    stockCorrected: 0,
    message: null,
    ...change,
  };
}

const ended = run({ status: "succeeded", phase: null, rowsRead: 2000 });

describe("newestRun", () => {
  test.each([
    ["fewer rows", run(), run({ rowsRead: 499 })],
    ["an earlier phase", run(), run({ phase: "waiting_for_shopify", rowsRead: 0 })],
    ["a run that was still going", ended, run({ rowsRead: 2000 })],
    ["an older run", run(), run({ id: "z", startedAt: "2026-12-26T10:00:00.000Z" })],
    ["no run", run(), null],
  ])("%s never replaces newer progress", (_name, known, incoming) => {
    expect(newestRun(known, incoming, false)).toBe(known);
    expect(newestRun(incoming, known, true)).toBe(known);
  });

  test("a run that ended is replaced by the next one", () => {
    const next = run({ id: "a", startedAt: "2026-12-27T11:00:00.000Z", rowsRead: 0 });
    expect(newestRun(ended, next, true)).toBe(next);
  });

  test("with equal progress, an overtaken answer does not bring back its message", () => {
    const waiting = run({ message: "Shopify is busy." });
    expect(newestRun(waiting, run(), true)).toBe(waiting);
    const later = run();
    expect(newestRun(waiting, later, false)).toBe(later);
  });
});

test("hasNewlyEnded is true once for each run", () => {
  expect(hasNewlyEnded(run(), ended)).toBe(true);
  expect(hasNewlyEnded(null, ended)).toBe(true);
  expect(hasNewlyEnded(run({ id: "a" }), ended)).toBe(true);
  expect(hasNewlyEnded(ended, ended)).toBe(false);
  expect(hasNewlyEnded(null, run())).toBe(false);
  expect(hasNewlyEnded(null, null)).toBe(false);
});

describe("nextCallDelay", () => {
  const state = (waitSeconds: number | null) => ({
    data: { waitSeconds, failedAt: null },
    error: null,
    fetchStatus: "idle" as const,
  });

  test("waits as long as the server asks", () => {
    expect(nextCallDelay(state(5))).toBe(5000);
  });

  test("0 seconds calls again at once instead of never", () => {
    expect(nextCallDelay(state(0))).toBe(1);
  });

  test("does not call again after the end, during a call or after a refusal", () => {
    expect(nextCallDelay(state(null))).toBe(false);
    expect(nextCallDelay({ ...state(0), fetchStatus: "fetching" })).toBe(false);
    expect(
      nextCallDelay({ ...state(0), error: new RequestError(403, "FORBIDDEN") }),
    ).toBe(false);
  });

  test("waits 15 seconds after a failed call", () => {
    expect(nextCallDelay({ ...state(0), data: resultAfterFailure(run()) })).toBe(
      15_000,
    );
  });
});

test("isRetrying ends when the import moves", () => {
  const failed = resultAfterFailure(run());
  expect(isRetrying(failed, run())).toBe(true);
  expect(isRetrying(failed, run({ rowsRead: 501 }))).toBe(false);
  expect(isRetrying({ waitSeconds: 0, failedAt: null }, run())).toBe(false);
  expect(isRetrying(undefined, run())).toBe(false);
});

test("pollDelay polls only a running import that has not stopped", () => {
  expect(pollDelay(run(), false)).toBe(3000);
  expect(pollDelay(run(), true)).toBe(false);
  expect(pollDelay(ended, false)).toBe(false);
  expect(pollDelay(null, false)).toBe(false);
});

test.each([
  [0, NETWORK_ERROR, true, "retry"],
  [500, "INTERNAL_ERROR", true, "retry"],
  [504, "UNKNOWN", true, "retry"],
  [429, "UNKNOWN", true, "retry"],
  [503, "SHOPIFY_NOT_CONNECTED", false, "retry"],
  [401, "UNAUTHENTICATED", false, "signIn"],
  [403, "FORBIDDEN", false, "none"],
  [403, "INVALID_ORIGIN", false, "none"],
  [404, "SYNC_RUN_NOT_FOUND", false, "reload"],
])("%i %s: retried alone %s, offers %s", (status, code, retried, action) => {
  const error = new RequestError(status, code);
  expect(canRetry(error)).toBe(retried);
  expect(describeImportError(error, "Failed").action).toBe(action);
});
