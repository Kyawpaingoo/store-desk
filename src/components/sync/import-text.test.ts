import { describe, expect, test } from "vitest";
import type { SyncProgress } from "@/modules/sync/sync-progress";
import { importAnnouncement, RETRY_TEXT, rowsText } from "./import-text";

const running: SyncProgress = {
  id: "a",
  type: "import",
  status: "running",
  phase: "saving",
  startedAt: "2026-12-27T10:00:00.000Z",
  finishedAt: null,
  startedBy: null,
  rowsRead: 500,
  rowCount: 2000,
  rowsChanged: 10,
  stockCorrected: 0,
  message: null,
};

describe("importAnnouncement", () => {
  test("stays the same while rows are read", () => {
    expect(importAnnouncement({ ...running, rowsRead: 900 }, false)).toBe(
      importAnnouncement(running, false),
    );
  });

  test("includes what the import waits for", () => {
    const text = importAnnouncement({ ...running, message: "Busy." }, true);
    expect(text).toBe(
      `Import running. Saving products and stock levels. Busy. ${RETRY_TEXT}`,
    );
  });

  test("says how the import ended", () => {
    const end = { ...running, phase: null, rowsChanged: 1234 };
    expect(importAnnouncement({ ...end, status: "succeeded" }, false)).toBe(
      "The last import succeeded. 1,234 rows changed.",
    );
    expect(
      importAnnouncement({ ...end, status: "failed", message: "Why." }, false),
    ).toBe("The last import failed. Why.");
  });
});

test("rowsText uses the singular for one row", () => {
  expect(rowsText(1)).toBe("1 row");
  expect(rowsText(0)).toBe("0 rows");
});
