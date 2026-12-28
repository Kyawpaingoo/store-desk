import type { QueryClient } from "@tanstack/react-query";
import { RequestError } from "@/components/request";
import type { StockEdits, StockEditsAction } from "./stock-edits";
import { fetchLocationStock, STOCK_LIST_KEY } from "./stock-list";

export const CHECK_INTERVAL_MS = 15_000;

/** The server will give the same answer until the user does something. */
export function isRefused(error: Error | null) {
  return (
    error instanceof RequestError && [401, 403, 404].includes(error.status)
  );
}

/** No interval after a refusal. The next check then runs when the user comes back to the tab. */
export function checkInterval(error: Error | null) {
  return isRefused(error) ? false : CHECK_INTERVAL_MS;
}

/** Loads the list on screen and every edited row again. */
export async function checkStock(
  client: QueryClient,
  edits: StockEdits,
  dispatch: (action: StockEditsAction) => void,
) {
  const locationIds = new Set(
    [...edits.values()].map((edit) => edit.locationId),
  );
  const results = await Promise.allSettled([
    client.refetchQueries(
      { queryKey: [STOCK_LIST_KEY], type: "active" },
      { cancelRefetch: false, throwOnError: true },
    ),
    ...[...locationIds].map(async (locationId) => {
      dispatch({
        type: "refresh",
        locationId,
        rows: await loadLocation(locationId),
      });
    }),
  ]);
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

/** Null when the location is gone. */
async function loadLocation(locationId: string) {
  try {
    return await fetchLocationStock(locationId);
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) return null;
    throw error;
  }
}
