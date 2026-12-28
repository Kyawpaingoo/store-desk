import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditSupplierButton } from "@/components/suppliers/supplier-form-dialog";
import { SupplierFacts } from "@/components/suppliers/supplier-facts";
import { SupplierItems } from "@/components/suppliers/supplier-items";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import { getSupplier } from "@/modules/purchasing/supplier-read";

export const metadata: Metadata = { title: "Supplier" };

export default function SupplierPage({ params }: PageProps<"/suppliers/[id]">) {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <Suspense fallback={<SupplierSkeleton />}>
        <Supplier params={params} />
      </Suspense>
    </main>
  );
}

async function Supplier({
  params,
}: Pick<PageProps<"/suppliers/[id]">, "params">) {
  const { user } = await requirePageSession();
  const supplier = await getSupplier((await params).id);
  if (!supplier) notFound();

  const { id, name, email, currency, leadTimeDays, itemCount } = supplier;
  const summary = { id, name, email, currency, leadTimeDays, itemCount };
  const isManager = user.role === "manager";

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-lg font-semibold tracking-tight wrap-anywhere">
          {name}
        </h1>
        <div className="ml-auto flex gap-2">
          <Button asChild variant="ghost">
            <Link href="/suppliers">All suppliers</Link>
          </Button>
          {isManager && <EditSupplierButton supplier={summary} />}
        </div>
      </div>
      <SupplierFacts supplier={summary} />
      <SupplierItems supplier={supplier} isManager={isManager} />
    </>
  );
}

function SupplierSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">Loading the supplier...</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
