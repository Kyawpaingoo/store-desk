import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AddRateButton } from "@/components/fx-rates/add-rate-button";
import {
  CurrentRates,
  RateHistory,
} from "@/components/fx-rates/fx-rate-tables";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import { getFxRates } from "@/modules/purchasing/fx-rate-read";

export const metadata: Metadata = { title: "Exchange rates" };

export default function ExchangeRatesPage() {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Exchange rates</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Rates convert the total of an order for display. A rate works in one
        direction only: USD to THB does not give THB to USD. Old rates cannot be
        changed. The newest rate that has started counts.
      </p>
      <Suspense fallback={<RatesSkeleton />}>
        <Rates />
      </Suspense>
    </main>
  );
}

async function Rates() {
  const { user } = await requirePageSession();
  const rates = await getFxRates();

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {user.role === "manager" && <AddRateButton />}
        <Button asChild variant="outline">
          <Link href="/suppliers">All suppliers</Link>
        </Button>
      </div>
      <div className="flex max-w-3xl flex-col gap-6">
        <CurrentRates current={rates.current} />
        <RateHistory {...rates} />
      </div>
    </>
  );
}

function RatesSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading exchange rates...</span>
      <Skeleton className="h-64 w-full max-w-3xl" />
    </div>
  );
}
