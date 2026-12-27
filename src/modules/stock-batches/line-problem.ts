export const NOT_STOCKED = "NOT_STOCKED";

const NO_ANSWER =
  "Shopify did not confirm this change. It may or may not have been made. Retry to find out.";
const NO_ACCESS =
  "Shopify refused access. Ask the person who installed StockDesk to check the app, then retry.";
const GONE = "Shopify no longer stocks this variant at this location.";

const PROBLEMS: Record<string, string> = {
  TIMEOUT: NO_ANSWER,
  NETWORK: NO_ANSWER,
  SERVER_ERROR: NO_ANSWER,
  UNREADABLE_RESPONSE: NO_ANSWER,
  CONCURRENT_REQUEST: NO_ANSWER,
  THROTTLED: "Shopify is busy. Wait a minute, then retry.",
  TOKEN_REFUSED: NO_ACCESS,
  UNAUTHORIZED: NO_ACCESS,
  ACCESS_DENIED: NO_ACCESS,
  SHOP_INACTIVE: "The Shopify store is not active.",
  [NOT_STOCKED]: GONE,
  ITEM_NOT_STOCKED_AT_LOCATION: GONE,
  INVALID_INVENTORY_ITEM: GONE,
  INVALID_LOCATION: "This location no longer exists in Shopify.",
};

export function describeLineProblem(code: string) {
  return PROBLEMS[code] ?? `Shopify refused this change (${code}).`;
}
