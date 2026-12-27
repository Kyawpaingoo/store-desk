import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewScreen } from "@/components/review/review-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import { listActiveLocations } from "@/modules/stock/locations";

export const metadata: Metadata = { title: "Review changes" };

export default function ReviewPage() {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Review changes</h1>
      <Suspense fallback={<ReviewSkeleton />}>
        <Review />
      </Suspense>
    </main>
  );
}

async function Review() {
  await requirePageSession();
  return <ReviewScreen locations={await listActiveLocations()} />;
}

function ReviewSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading changes...</span>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
