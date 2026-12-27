import { expect, test, vi } from "vitest";
import { assertSameOrigin } from "./origin";

vi.mock("./env", () => ({
  env: { BETTER_AUTH_URL: "https://stockdesk.example" },
}));

function requestFrom(origin?: string) {
  return new Request("https://stockdesk.example/api/stock-batches", {
    method: "POST",
    headers: origin === undefined ? {} : { Origin: origin },
  });
}

test("the app's own origin is accepted", () => {
  expect(() =>
    assertSameOrigin(requestFrom("https://stockdesk.example")),
  ).not.toThrow();
});

test.each([
  ["another site", "https://attacker.example"],
  ["a lookalike host", "https://stockdesk.example.attacker.example"],
  ["another scheme", "http://stockdesk.example"],
  ["another port", "https://stockdesk.example:8443"],
  ["an opaque origin", "null"],
  ["no origin", undefined],
])("%s is refused", (_label, origin) => {
  expect(() => assertSameOrigin(requestFrom(origin))).toThrow(
    expect.objectContaining({ status: 403, code: "INVALID_ORIGIN" }),
  );
});
