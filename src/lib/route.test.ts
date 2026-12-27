import { afterEach, expect, test, vi } from "vitest";
import { AppError } from "./errors";
import { handleRoute } from "./route";

vi.mock("next/navigation", () => ({ unstable_rethrow: () => undefined }));

afterEach(() => vi.restoreAllMocks());

const request = new Request("https://stockdesk.example/api/example");

test("a known error keeps its status", async () => {
  const route = handleRoute(() =>
    Promise.reject(new AppError(403, "FORBIDDEN", "No.")),
  );

  expect((await route(request)).status).toBe(403);
});

test("an unknown error is logged and hidden from the caller", async () => {
  const write = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const route = handleRoute(() => Promise.reject(new Error("column missing")));

  const response = await route(request);

  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("column missing");
  expect(write.mock.calls[0][0]).toContain("column missing");
});
