import { expect, test } from "vitest";
import { NETWORK_ERROR, RequestError } from "@/components/request";
import { describeSupplierError, INVALID_LINK } from "./supplier-error";

test("every link that does not work gives the same message", () => {
  const error = new RequestError(404, "LINK_NOT_VALID");

  expect(describeSupplierError(error, false)).toBe(INVALID_LINK);
  expect(describeSupplierError(error, true)).toBe(INVALID_LINK);
});

test.each([
  [429, "TOO_MANY_REQUESTS", "Too many requests"],
  [0, NETWORK_ERROR, "No connection"],
  [500, "INTERNAL_ERROR", "Something went wrong"],
])("status %i can be tried again", (status, code, title) => {
  const message = describeSupplierError(new RequestError(status, code), false);

  expect(message).toMatchObject({ title, canRetry: true });
});

test("a lost answer is not called unsent", () => {
  const error = new RequestError(0, NETWORK_ERROR);

  expect(describeSupplierError(error, true).text).toContain("not certain");
});
