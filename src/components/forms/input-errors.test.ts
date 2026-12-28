import { expect, test } from "vitest";
import { NETWORK_ERROR, RequestError } from "@/components/request";
import { newSupplierSchema } from "@/modules/purchasing/supplier";
import {
  checkInput,
  describeWriteError,
  readWholeNumber,
} from "./input-errors";

test("readWholeNumber tells an empty field from a wrong one", () => {
  expect(readWholeNumber(" ")).toBeNull();
  expect(readWholeNumber("0")).toBe(0);
  expect(readWholeNumber("1,200")).toBe(1200);
  expect(readWholeNumber("1.5")).toBeNaN();
  expect(readWholeNumber("two")).toBeNaN();
});

test("checkInput gives one message for each wrong input", () => {
  const input = { name: " ", email: "", currency: "USD", leadTimeDays: NaN };

  expect(checkInput(newSupplierSchema, input)).toEqual({
    name: "Enter a name.",
    leadTimeDays: expect.stringContaining("Enter a whole number"),
  });
  expect(
    checkInput(newSupplierSchema, { ...input, name: "A", leadTimeDays: null }),
  ).toEqual({});
});

test.each([
  [403, "FORBIDDEN", "Only a manager"],
  [404, "SUPPLIER_NOT_FOUND", "no longer exists"],
  [409, "SUPPLIER_NAME_USED", "Another supplier"],
  [500, "INTERNAL_ERROR", "Something went wrong"],
])("a %i with %s says what to do", (status, code, text) => {
  const message = describeWriteError(new RequestError(status, code), "Not saved");

  expect(message.title).toBe("Not saved");
  expect(message.text).toContain(text);
  expect(message.needsSignIn).toBe(false);
});

test("a lost answer does not say that nothing was saved", () => {
  const error = new RequestError(0, NETWORK_ERROR);
  const { title, text } = describeWriteError(error, "Not saved");

  expect(title).toBe("Could not reach StockDesk");
  expect(text).toContain("not certain");
});

test("an ended session asks for a new sign-in", () => {
  const error = new RequestError(401, "UNAUTHENTICATED");
  expect(describeWriteError(error, "Not saved").needsSignIn).toBe(true);
});
