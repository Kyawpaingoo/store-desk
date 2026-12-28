"use client";

import { TriangleAlertIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { formatCount } from "@/components/format";
import { describeCreateError } from "@/components/orders/order-error";
import { OrderError } from "@/components/orders/order-error-message";
import { variantName } from "@/components/suppliers/variant-text";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useCreateOrders } from "@/hooks/use-create-orders";
import {
  ORDER_MAX_LINES,
  type NewPurchaseOrdersAnswer,
} from "@/modules/purchasing/purchase-order";
import { countText } from "./count-text";
import { openOrderText, type OrderPlan } from "./reorder-list";

interface CreateOrdersButtonProps {
  plan: OrderPlan;
  onCreated: (orders: NewPurchaseOrdersAnswer["orders"]) => void;
  /** Called after the dialog closed, because the button can no longer be used then. */
  onFocusCreated: () => void;
}

export function CreateOrdersButton({
  plan,
  onCreated,
  onFocusCreated,
}: CreateOrdersButtonProps) {
  const router = useRouter();
  const warningId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const isCreated = useRef(false);
  const { create, clearError, isPending, error } = useCreateOrders();

  const { lines, orders, invalid, alreadyOrdered } = plan;
  const canCreate =
    lines.length > 0 && lines.length <= ORDER_MAX_LINES && invalid.length === 0;
  const orderCount = countText(orders.length, "order");

  function changeOpen(open: boolean) {
    // Closing now would hide the answer.
    if (isPending || (open && !canCreate)) return;
    if (open) isCreated.current = false;
    clearError();
    setIsOpen(open);
  }

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          aria-disabled={!canCreate}
          className="aria-disabled:cursor-default aria-disabled:opacity-50"
        >
          Create orders
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        onCloseAutoFocus={(event) => {
          if (!isCreated.current) return;
          event.preventDefault();
          onFocusCreated();
        }}
      >
        <DialogHeader>
          <DialogTitle>Create {orderCount}?</DialogTitle>
          <DialogDescription>
            One draft for each supplier. You can change a draft before you
            submit it.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-lg border">
          {orders.map(({ supplierId, supplierName, lineCount }) => (
            <li
              key={supplierId}
              className="flex justify-between gap-4 px-3 py-2"
            >
              <span className="font-medium wrap-anywhere">{supplierName}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {countText(lineCount, "item")}
              </span>
            </li>
          ))}
        </ul>
        {alreadyOrdered.length > 0 && (
          <section
            aria-labelledby={warningId}
            className="flex flex-col gap-2 rounded-lg border p-3"
          >
            <h3 id={warningId} className="flex items-center gap-1.5 font-medium">
              <TriangleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
              {countText(alreadyOrdered.length, "item")} already on an open order
            </h3>
            <p className="text-muted-foreground">
              These orders are not approved yet, so the suggestions do not count
              them. You can still go on.
            </p>
            <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto tabular-nums">
              {alreadyOrdered.map(({ id, row }) => (
                <li key={id} className="wrap-anywhere">
                  <span className="font-medium">{variantName(row.variant)}</span>
                  {row.openOrders.map((order) => (
                    <span key={order.id} className="block text-muted-foreground">
                      {openOrderText(order)}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        )}
        {error && (
          <OrderError
            message={describeCreateError(error)}
            reloadLabel="Load the current list"
            onReload={() => {
              router.refresh();
              changeOpen(false);
            }}
          />
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button
              variant="outline"
              aria-disabled={isPending}
              className="aria-disabled:cursor-default aria-disabled:opacity-50"
            >
              Cancel
            </Button>
          </DialogClose>
          <Button
            aria-disabled={isPending}
            onClick={() =>
              create(lines, (created) => {
                isCreated.current = true;
                setIsOpen(false);
                onCreated(created);
              })
            }
          >
            {isPending ? "Creating..." : `Create ${orderCount}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Says why "Create orders" cannot be used, or what it will do. */
export function planText({ lines, orders, invalid }: OrderPlan) {
  if (invalid.length > 0) {
    return `${countText(invalid.length, "selected item")} without a quantity from 1 to 1,000,000: ${invalid
      .slice(0, 3)
      .map(({ sku, product }) => sku || product)
      .join(", ")}${invalid.length > 3 ? " and others" : ""}.`;
  }
  if (lines.length === 0) return "Select the items to order.";
  if (lines.length > ORDER_MAX_LINES) {
    return `${formatCount(lines.length)} items are selected. Choose at most ${ORDER_MAX_LINES} at a time.`;
  }
  return `${countText(lines.length, "item")} selected, for ${countText(orders.length, "supplier")}.`;
}
