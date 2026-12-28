import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrderScreen } from "@/components/orders/order-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import { getPurchaseOrderFor } from "@/modules/purchasing/purchase-order-read";

export const metadata: Metadata = { title: "Order" };

export default function OrderPage({ params }: PageProps<"/orders/[id]">) {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <Suspense fallback={<OrderSkeleton />}>
        <Order params={params} />
      </Suspense>
    </main>
  );
}

async function Order({ params }: Pick<PageProps<"/orders/[id]">, "params">) {
  const { user } = await requirePageSession();
  const order = await getPurchaseOrderFor(user, (await params).id);
  if (!order) notFound();
  return (
    <OrderScreen
      key={order.id}
      initial={order}
      viewer={{
        isManager: user.role === "manager",
        isCreator: order.createdById === user.id,
      }}
    />
  );
}

function OrderSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">Loading the order...</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
