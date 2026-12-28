import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderList } from "@/components/orders/order-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageSession } from "@/lib/session";
import { listPurchaseOrders } from "@/modules/purchasing/purchase-order-read";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold tracking-tight">Orders</h1>
      <Suspense fallback={<OrdersSkeleton />}>
        <Orders />
      </Suspense>
    </main>
  );
}

async function Orders() {
  await requirePageSession();
  return <OrderList orders={await listPurchaseOrders()} />;
}

function OrdersSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading orders...</span>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
