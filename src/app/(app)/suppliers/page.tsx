import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AddSupplierButton } from "@/components/suppliers/supplier-form-dialog";
import { SupplierTable } from "@/components/suppliers/supplier-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import { listSuppliers } from "@/modules/purchasing/supplier-read";

export const metadata: Metadata = { title: "Suppliers" };

export default function SuppliersPage() {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Suppliers</h1>
      <Suspense fallback={<SuppliersSkeleton />}>
        <Suppliers />
      </Suspense>
    </main>
  );
}

async function Suppliers() {
  const { user } = await requirePageSession();
  const suppliers = await listSuppliers();
  const isManager = user.role === "manager";

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {isManager && <AddSupplierButton />}
        <Button asChild variant="outline">
          <Link href="/suppliers/exchange-rates">Exchange rates</Link>
        </Button>
      </div>
      <SupplierTable suppliers={suppliers} isManager={isManager} />
    </>
  );
}

function SuppliersSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading suppliers...</span>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
