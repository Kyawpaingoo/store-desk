import { afterEach, expect, test, vi } from "vitest";
import { logger } from "./logger";
import { requestContext } from "./request-context";

afterEach(() => vi.restoreAllMocks());

test("a line is JSON with the request ID and no secrets", () => {
  const write = vi.spyOn(console, "error").mockImplementation(() => undefined);

  requestContext.run({ requestId: "r1" }, () =>
    logger.error("Call failed", { batchId: "b1", token: "sensitive" }),
  );

  expect(write).toHaveBeenCalledOnce();
  expect(JSON.parse(String(write.mock.calls[0][0]))).toEqual({
    requestId: "r1",
    batchId: "b1",
    token: "[redacted]",
    time: expect.any(String),
    level: "error",
    message: "Call failed",
  });
});
