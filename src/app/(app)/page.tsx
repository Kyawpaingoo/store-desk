import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { Suspense } from "react";
import { loadAllStock, stockListOptions } from "@/components/stock/stock-list";
import { StockScreen } from "@/components/stock/stock-screen";
import { StockSkeleton } from "@/components/stock/stock-skeleton";
import { readStockView } from "@/components/stock/stock-view";
import { requirePageSession } from "@/lib/session";
import { listActiveLocations } from "@/modules/stock/locations";
import { getStockPage } from "@/modules/stock/stock-grid";

export const metadata: Metadata = { title: "Stock" };

type SearchParams = PageProps<"/">["searchParams"];

export default function StockPage({ searchParams }: PageProps<"/">) {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Stock</h1>
      <Suspense fallback={<StockSkeleton />}>
        <Stock searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Stock({ searchParams }: { searchParams: SearchParams }) {
  await requirePageSession();
  const [locations, params] = await Promise.all([
    listActiveLocations(),
    searchParams,
  ]);
  const view = readStockView((name) => params[name], locations);

  const queryClient = new QueryClient();
  if (locations.some(({ id }) => id === view.location)) {
    await queryClient.query({
      ...stockListOptions(view),
      queryFn: () =>
        loadAllStock((cursor) => getStockPage({ ...view, cursor })),
    });
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <StockScreen locations={locations} />
    </HydrationBoundary>
  );
}
