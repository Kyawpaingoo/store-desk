import { expect, test } from "vitest";
import {
  isTemporaryError,
  NETWORK_ERROR,
  RequestError,
} from "@/components/request";
import { describeStockError } from "./stock-error";

test.each([
  [401, "UNAUTHENTICATED", "signIn", false],
  [403, "FORBIDDEN", "none", false],
  [404, "LOCATION_NOT_FOUND", "none", false],
  [400, "INVALID_CURSOR", "restart", false],
  [400, "INVALID_INPUT", "retry", false],
  [500, "INTERNAL_ERROR", "retry", true],
  [0, NETWORK_ERROR, "retry", true],
])("%i %s offers %s", (status, code, action, temporary) => {
  const error = new RequestError(status, code);

  expect(describeStockError(error).action).toBe(action);
  expect(isTemporaryError(error)).toBe(temporary);
});

test("an unexpected error can be retried by hand", () => {
  expect(describeStockError(new TypeError("x")).action).toBe("retry");
  expect(isTemporaryError(new TypeError("x"))).toBe(false);
});
