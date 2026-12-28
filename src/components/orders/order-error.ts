import {
  describeWriteError,
  type WriteErrorMessage,
} from "@/components/forms/input-errors";
import { NETWORK_ERROR, RequestError } from "@/components/request";

export interface OrderErrorMessage extends WriteErrorMessage {
  /** The page shows old data, and only loading it again can help. */
  needsReload: boolean;
}

const CHANGED: Record<string, string> = {
  REORDER_CHANGED:
    "An item or its preferred supplier has changed. No order was created. Load the current list, check it and create the orders again.",
  REORDER_SETUP_NEEDED:
    "An item has no lead time or carton size any more. No order was created. Load the current list, check it and create the orders again.",
  ORDER_VERSION_CHANGED:
    "Somebody else changed this order. Load the latest version. What you typed stays in its fields.",
  ORDER_NOT_DRAFT:
    "Somebody else has already submitted this order, so it cannot be changed any more. Load the latest version to see it.",
};

export function describeOrderError(
  error: Error,
  title: string,
): OrderErrorMessage {
  const code = error instanceof RequestError ? error.code : "UNKNOWN";
  const changed = CHANGED[code];
  if (changed) {
    return { title, text: changed, needsSignIn: false, needsReload: true };
  }
  const message = { ...describeWriteError(error, title), needsReload: false };
  if (code === "ORDER_TOO_LARGE") {
    message.text =
      "The total of an order is too large. Check the unit costs and quantities.";
  }
  return message;
}

/** The same request never creates its orders twice, so trying again is safe. */
export function describeCreateError(error: Error): OrderErrorMessage {
  const message = describeOrderError(error, "No order was created");
  const isUncertain =
    error instanceof RequestError &&
    (error.code === NETWORK_ERROR || error.status >= 500);
  if (!isUncertain) return message;
  return {
    ...message,
    title: "It is not certain that the orders were created",
    text: "Check your connection, then press “Create” again. The orders are never created twice. If you change your choice first, look at the Orders page before you go on.",
  };
}
