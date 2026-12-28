import { NETWORK_ERROR, RequestError } from "@/components/request";

export interface SupplierErrorMessage {
  title: string;
  text: string;
  canRetry: boolean;
}

/** The same for every reason, so the page does not tell which links exist. */
export const INVALID_LINK: SupplierErrorMessage = {
  title: "This link does not work",
  text: "It is incomplete, or it has ended or been replaced. Ask the store for a new link.",
  canRetry: false,
};

export function isInvalidLink(error: Error | null) {
  return error instanceof RequestError && error.status === 404;
}

export function describeSupplierError(
  error: Error,
  isReply: boolean,
): SupplierErrorMessage {
  if (isInvalidLink(error)) return INVALID_LINK;
  const { status, code } =
    error instanceof RequestError ? error : { status: 500, code: "UNKNOWN" };

  if (status === 429) {
    return {
      title: "Too many requests",
      text: "Wait a minute, then try again.",
      canRetry: true,
    };
  }
  if (code === NETWORK_ERROR) {
    return {
      title: "No connection",
      text: isReply
        ? "It is not certain that your answer arrived. Check your connection and send it again. Only the first answer counts."
        : "Check your internet connection, then try again.",
      canRetry: true,
    };
  }
  if (status === 400) {
    return {
      title: "Your answer was not accepted",
      text: "Check the reason, then send it again.",
      canRetry: true,
    };
  }
  return {
    title: "Something went wrong",
    text: isReply
      ? "Your answer may not have been saved. Send it again in a moment. Only the first answer counts."
      : "The order could not be loaded. Try again in a moment.",
    canRetry: true,
  };
}
