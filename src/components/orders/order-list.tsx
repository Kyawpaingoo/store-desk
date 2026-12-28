import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { formatAmount, formatCount } from "@/components/format";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import type { PurchaseOrderSummary } from "@/modules/purchasing/purchase-order";
import { OrderStatusBadge } from "./order-status-badge";

const CELL = "px-3 py-2 max-sm:px-2";

export function OrderList({ orders }: { orders: PurchaseOrderSummary[] }) {
  if (orders.length === 0) {
    return (
      <Message
        title="No orders yet"
        text="Select items on the Reorder page and create the first order there."
      >
        <Button asChild variant="outline">
          <Link href="/reorder">Go to Reorder</Link>
        </Button>
      </Message>
    );
  }

  return (
    <div className="shrink-0 overflow-x-auto rounded-lg border">
      <table aria-label="Orders" className="w-full text-left text-sm">
        <thead className="border-b bg-muted/50 text-muted-foreground">
          <tr className="*:px-3 *:py-2 *:font-medium max-sm:*:px-2">
            <th scope="col">Order</th>
            <th scope="col" className="max-sm:hidden">
              Supplier
            </th>
            <th scope="col">Status</th>
            <th scope="col" className="text-right max-sm:hidden">
              Items
            </th>
            <th scope="col" className="text-right">
              Total
            </th>
            <th scope="col" className="max-sm:hidden">
              Created
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrderRow({ order }: { order: PurchaseOrderSummary }) {
  const { id, number, supplierName, status, currency, total } = order;

  return (
    <tr className="align-top hover:bg-muted/50">
      <th scope="row" className={`${CELL} font-medium`}>
        <Link
          href={`/orders/${id}`}
          className="underline-offset-4 hover:underline"
        >
          {number}
        </Link>
        <span className="block text-xs font-normal wrap-anywhere text-muted-foreground sm:hidden">
          {supplierName}
        </span>
      </th>
      <td className={`${CELL} wrap-anywhere max-sm:hidden`}>{supplierName}</td>
      <td className={CELL}>
        <OrderStatusBadge status={status} />
      </td>
      <td className={`${CELL} text-right tabular-nums max-sm:hidden`}>
        {formatCount(order.lineCount)}
      </td>
      <td className={`${CELL} text-right whitespace-nowrap tabular-nums`}>
        {currency} {formatAmount(total)}
      </td>
      <td className={`${CELL} tabular-nums max-sm:hidden`}>
        <DateTime iso={order.createdAt} />
        <span className="block text-muted-foreground">{order.createdBy}</span>
      </td>
    </tr>
  );
}
