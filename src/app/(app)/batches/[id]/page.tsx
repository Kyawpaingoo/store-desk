import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BatchScreen } from "@/components/batches/batch-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { AppError } from "@/lib/errors";
import { requirePageSession } from "@/lib/session";
import { getBatch } from "@/modules/stock-batches/batch-read";

export const metadata: Metadata = { title: "Save to Shopify" };

export default function BatchPage({ params }: PageProps<"/batches/[id]">) {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Save to Shopify</h1>
      <Suspense fallback={<BatchSkeleton />}>
        <Batch params={params} />
      </Suspense>
    </main>
  );
}

async function Batch({ params }: Pick<PageProps<"/batches/[id]">, "params">) {
  const { user } = await requirePageSession();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();

  const batch = await getBatch(user, id.data).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 404) return null;
    throw error;
  });
  if (!batch) notFound();
  return <BatchScreen key={batch.id} initial={batch} />;
}

function BatchSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading the save...</span>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
