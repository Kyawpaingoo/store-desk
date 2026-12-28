import { expect, test } from "vitest";
import { NETWORK_ERROR, RequestError } from "@/components/request";
import { describeCreateError, describeOrderError } from "./order-error";

test.each([
  "ORDER_VERSION_CHANGED",
  "ORDER_STATUS_CHANGED",
  "ORDER_NOT_DRAFT",
  "OWN_ORDER",
  "REORDER_CHANGED",
])(
  "%s offers to load the current data",
  (code) => {
    const message = describeOrderError(new RequestError(409, code), "Not saved");

    expect(message.title).toBe("Not saved");
    expect(message.needsReload).toBe(true);
  },
);

test.each([
  [0, NETWORK_ERROR],
  [500, "INTERNAL_ERROR"],
])("status %i does not claim that no order was created", (status, code) => {
  const { title, text } = describeCreateError(new RequestError(status, code));

  expect(title).toContain("not certain");
  expect(text).toContain("never created twice");
});

test("a refused request created nothing", () => {
  const error = new RequestError(409, "REORDER_SETUP_NEEDED");
  expect(describeCreateError(error).title).toBe("No order was created");
});
