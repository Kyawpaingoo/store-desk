import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActivityFilters } from "@/components/activity/activity-filters";
import { ActivityTable } from "@/components/activity/activity-table";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import {
  activityQuerySchema,
  type ActivityQuery,
} from "@/modules/activity/activity";
import { getActivityPage, listPeople } from "@/modules/activity/activity-feed";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage({
  searchParams,
}: PageProps<"/activity">) {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Activity</h1>
      <Suspense fallback={<ActivitySkeleton />}>
        <Activity searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Activity({
  searchParams,
}: Pick<PageProps<"/activity">, "searchParams">) {
  await requirePageSession();
  const query = activityQuerySchema.parse(await searchParams);
  const [{ entries, nextCursor }, people] = await Promise.all([
    getActivityPage(query),
    listPeople(),
  ]);

  return (
    <>
      <ActivityFilters query={query} people={people} />
      {entries.length > 0 ? (
        <ActivityTable entries={entries} />
      ) : (
        <NoActivity query={query} />
      )}
      <nav aria-label="Activity pages" className="flex gap-2">
        {query.before && (
          <Button asChild variant="outline">
            <Link href={pageHref(query, null)}>Newest</Link>
          </Button>
        )}
        {nextCursor && (
          <Button asChild variant="outline">
            <Link href={pageHref(query, nextCursor)}>Older</Link>
          </Button>
        )}
      </nav>
    </>
  );
}

function pageHref({ by, type, sku }: ActivityQuery, before: string | null) {
  const params = new URLSearchParams();
  if (by) params.set("by", by);
  if (type) params.set("type", type);
  if (sku) params.set("sku", sku);
  if (before) params.set("before", before);
  return `/activity?${params}`;
}

function NoActivity({ query: { by, type, sku } }: { query: ActivityQuery }) {
  return by || type || sku ? (
    <Message
      title="No activity matches these filters"
      text="Change the filters, or clear them."
    />
  ) : (
    <Message
      title="No activity yet"
      text="Imports, saves and changes made in Shopify appear here."
    />
  );
}

function ActivitySkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading activity...</span>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
