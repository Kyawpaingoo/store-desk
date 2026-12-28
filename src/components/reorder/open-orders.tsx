"use client";

import { TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { OpenOrder } from "@/modules/purchasing/reorder-row";
import { openOrderText } from "./reorder-list";

interface OpenOrdersProps {
  /** How the item is called for screen readers. */
  name: string;
  /** The newest first, at least one. */
  orders: OpenOrder[];
}

/** Warns that somebody is already ordering this item. */
export function OpenOrders({ name, orders }: OpenOrdersProps) {
  const [newest, ...others] = orders;

  return (
    <span className="flex items-start gap-1 text-xs/4 font-normal whitespace-normal">
      <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
      <span>
        <OrderLink order={newest} />
        {others.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="link"
                className="ml-1 h-auto p-0 text-xs/4 underline"
                aria-label={`And ${others.length} more open orders with ${name}`}
              >
                and {others.length} more
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              aria-label={`Open orders with ${name}`}
              className="max-h-64 w-64 overflow-y-auto"
            >
              <ul className="flex flex-col gap-1.5 tabular-nums">
                {orders.map((order) => (
                  <li key={order.id}>
                    <OrderLink order={order} />
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        )}
      </span>
    </span>
  );
}

function OrderLink({ order }: { order: OpenOrder }) {
  return (
    <Link href={`/orders/${order.id}`} className="underline underline-offset-4">
      {openOrderText(order)}
    </Link>
  );
}
