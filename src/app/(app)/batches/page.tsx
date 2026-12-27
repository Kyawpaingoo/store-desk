import type { Metadata } from "next";
import { Suspense } from "react";
import { BatchList } from "@/components/batches/batch-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import { listBatches } from "@/modules/stock-batches/batch-read";

export const metadata: Metadata = { title: "Saves" };

export default function BatchesPage() {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Saves</h1>
      <Suspense fallback={<BatchesSkeleton />}>
        <Batches />
      </Suspense>
    </main>
  );
}

async function Batches() {
  await requirePageSession();
  return <BatchList batches={await listBatches()} />;
}

function BatchesSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading saves...</span>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
