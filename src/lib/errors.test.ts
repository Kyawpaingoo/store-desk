import { expect, test } from "vitest";
import { z } from "zod";
import { AppError, parseInput } from "./errors";

test("the response uses the shared error format", async () => {
  const response = new AppError(409, "CHANGED", "Reload.").toResponse();

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({
    error: { code: "CHANGED", message: "Reload.", fields: {} },
  });
});

test("invalid input names each field", () => {
  const schema = z.object({ lines: z.array(z.object({ quantity: z.int() })) });

  expect(() => parseInput(schema, { lines: [{ quantity: 1.5 }] })).toThrow(
    expect.objectContaining({
      status: 400,
      fields: { "lines.0.quantity": expect.any(String) },
    }),
  );
});
