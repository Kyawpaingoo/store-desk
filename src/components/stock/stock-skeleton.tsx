import { Skeleton } from "@/components/ui/skeleton";

const ROWS = Array.from({ length: 12 }, (_, index) => index);

export function StockSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Loading stock...</span>
      <Skeleton className="h-14 w-full max-w-2xl" />
      <StockGridSkeleton />
    </div>
  );
}

export function StockGridSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-lg border">
      <div className="h-9 rounded-t-lg border-b bg-muted" />
      {ROWS.map((row) => (
        <div
          key={row}
          className="flex h-9 items-center border-b px-3 last:border-b-0"
        >
          <Skeleton className="h-4 w-full" />
        </div>
      ))}
    </div>
  );
}
