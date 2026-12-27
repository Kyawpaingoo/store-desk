import { NETWORK_ERROR, RequestError } from "@/components/request";

export interface StockErrorMessage {
  title: string;
  text: string;
  action: "retry" | "restart" | "signIn" | "none";
}

export function describeStockError(error: Error): StockErrorMessage {
  if (error instanceof RequestError) {
    if (error.status === 401) {
      return {
        title: "Your session has ended",
        text: "Sign in again to continue.",
        action: "signIn",
      };
    }
    if (error.status === 403) {
      return {
        title: "You cannot view this stock",
        text: "Ask a manager for access.",
        action: "none",
      };
    }
    if (error.code === "LOCATION_NOT_FOUND") return LOCATION_NOT_FOUND;
    if (error.code === "INVALID_CURSOR") {
      return {
        title: "The list is out of date",
        text: "Load it again from the start.",
        action: "restart",
      };
    }
    if (error.code === NETWORK_ERROR) {
      return {
        title: "Could not reach StockDesk",
        text: "Check your connection, then try again.",
        action: "retry",
      };
    }
  }

  return {
    title: "Could not load stock",
    text: "Something went wrong on the server. Try again in a moment.",
    action: "retry",
  };
}

export const LOCATION_NOT_FOUND: StockErrorMessage = {
  title: "This location is not available",
  text: "It does not exist or is no longer active. Choose another location.",
  action: "none",
};
