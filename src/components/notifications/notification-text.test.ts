import { expect, test } from "vitest";
import type { NotificationView } from "@/modules/activity/notification";
import { notificationPath, notificationText } from "./notification-text";

const view: NotificationView = {
  id: "0b8f6c1e-3d0a-4b7e-9f57-5a5f2f1f0c01",
  type: "order_submitted",
  createdAt: "2026-12-28T10:00:00.000Z",
  read: false,
  who: "Sam Staff",
  order: { id: "one", number: "PO-0003" },
  batchId: null,
  note: null,
  conflicts: null,
};

test("an order notification names the person and the order", () => {
  expect(notificationText(view)).toBe("Sam Staff submitted PO-0003 for approval");
  expect(notificationText({ ...view, type: "order_declined", who: "Mill" })).toBe(
    "Mill declined PO-0003",
  );
  expect(notificationPath(view)).toBe("/orders/one");
});

test("a save with conflicts leads to the save", () => {
  const save: NotificationView = {
    ...view,
    type: "batch_finished_with_conflicts",
    order: null,
    batchId: "two",
    conflicts: 1,
  };

  expect(notificationText(save)).toBe("Your save finished with 1 conflict");
  expect(notificationPath(save)).toBe("/batches/two");
});
