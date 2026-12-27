import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { STOCK_LIST_KEY } from "@/components/stock/stock-list";

/** Call the result after the server has changed stock, so that no page shows the old numbers. */
export function useDropOldStock() {
  const client = useQueryClient();
  const router = useRouter();

  return () => {
    client.removeQueries({ queryKey: [STOCK_LIST_KEY], type: "inactive" });
    // The user may have gone to the grid while the last call was still running.
    void client.invalidateQueries({ queryKey: [STOCK_LIST_KEY] });
    // The router keeps visited pages for the Back button.
    router.refresh();
  };
}
