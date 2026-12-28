import type { Metadata } from "next";
import { Suspense } from "react";
import { ReorderScreen } from "@/components/reorder/reorder-screen";
import { StockGridSkeleton } from "@/components/stock/stock-skeleton";
import { requirePageSession } from "@/lib/session";
import { getReorderPage } from "@/modules/purchasing/reorder-read";

export const metadata: Metadata = { title: "Reorder" };

export default function ReorderPage() {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Reorder</h1>
      <Suspense fallback={<ReorderSkeleton />}>
        <Reorder />
      </Suspense>
    </main>
  );
}

async function Reorder() {
  const { user } = await requirePageSession();
  const page = await getReorderPage();
  return <ReorderScreen {...page} isManager={user.role === "manager"} />;
}

function ReorderSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading suggestions...</span>
      <StockGridSkeleton />
    </div>
  );
}
