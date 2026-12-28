import type { z } from "zod";
import { NETWORK_ERROR, RequestError } from "@/components/request";
import { parseQuantity } from "@/components/stock/quantity";

/** The first message for each input, by its name. */
export type FieldErrors = Record<string, string | undefined>;

/** Null when the field is empty. NaN, which every schema refuses, when it is not a whole number. */
export function readWholeNumber(text: string) {
  return text.trim() === "" ? null : (parseQuantity(text) ?? NaN);
}

/** The same check as on the server, so most mistakes show without a request. */
export function checkInput(schema: z.ZodType, input: unknown): FieldErrors {
  const errors: FieldErrors = {};
  for (const { path, message } of schema.safeParse(input).error?.issues ?? []) {
    errors[path.join(".")] ??= message;
  }
  return errors;
}

export interface WriteErrorMessage {
  title: string;
  text: string;
  needsSignIn: boolean;
}

export function describeWriteError(
  error: Error,
  title: string,
): WriteErrorMessage {
  const { status, code } =
    error instanceof RequestError ? error : { status: 500, code: "UNKNOWN" };

  if (status === 401) {
    return {
      title: "Your session has ended",
      text: "Sign in again in a new tab, then come back here and try again.",
      needsSignIn: true,
    };
  }
  if (code === NETWORK_ERROR) {
    return {
      title: "Could not reach StockDesk",
      text: "It is not certain that your change was saved. Check your connection and reload the page before you try again.",
      needsSignIn: false,
    };
  }
  return { title, text: errorText(status, code), needsSignIn: false };
}

function errorText(status: number, code: string) {
  if (code === "SUPPLIER_NAME_USED") {
    return "Another supplier already has this name. Use a different one.";
  }
  if (code === "SUPPLIER_CURRENCY_LOCKED") {
    return "The unit costs of the items are in the current currency. Keep it, or remove the items first.";
  }
  if (code === "SUPPLIER_ITEM_EXISTS") {
    return "This supplier already has this item. Reload the page to see it.";
  }
  if (code === "INVALID_ORIGIN") {
    return "Open StockDesk at its usual address and try again.";
  }
  if (status === 400) {
    return "Some values were not accepted. Check the fields, then try again.";
  }
  if (status === 403) {
    return "Only a manager can change this. Ask a manager to do it.";
  }
  if (status === 404) {
    return "This no longer exists. Reload the page to see what is there now.";
  }
  if (status === 409) {
    return "Somebody else changed this at the same time. Reload the page, then try again.";
  }
  return "Something went wrong on the server. Try again in a moment.";
}
