"use client";

import { useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useWrite } from "@/hooks/use-write";
import type { PurchaseOrderDetails } from "@/modules/purchasing/purchase-order";
import { describeOrderError } from "./order-error";
import { OrderError } from "./order-error-message";

interface SubmitOrderButtonProps {
  order: PurchaseOrderDetails;
  /** False while there are edits that are not saved. */
  canSubmit: boolean;
  onSubmitted: (order: PurchaseOrderDetails) => void;
  onReload: () => void;
  /** Called after the dialog closed, because this button is gone then. */
  onFocusOrder: () => void;
}

export function SubmitOrderButton({
  order,
  canSubmit,
  onSubmitted,
  onReload,
  onFocusOrder,
}: SubmitOrderButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const isSubmitted = useRef(false);
  const { send, clearError, isPending, error } = useWrite<PurchaseOrderDetails>({
    url: `/api/purchase-orders/${order.id}/submit`,
    method: "POST",
  });
  const withoutRate = order.converted
    .filter(({ rate }) => rate === null)
    .map(({ currency }) => currency);

  function changeOpen(open: boolean) {
    // Closing now would hide the answer.
    if (isPending || (open && !canSubmit)) return;
    clearError();
    setIsOpen(open);
  }

  return (
    <AlertDialog open={isOpen} onOpenChange={changeOpen}>
      <AlertDialogTrigger asChild>
        <Button
          aria-disabled={!canSubmit}
          className="aria-disabled:cursor-default aria-disabled:opacity-50"
        >
          Submit order
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (!isSubmitted.current) return;
          event.preventDefault();
          onFocusOrder();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Submit {order.number}?</AlertDialogTitle>
          <AlertDialogDescription>
            This saves the exchange rates of now on the order and locks it. Its
            lines, freight and duty can no longer be changed.
            {withoutRate.length > 0 &&
              ` There is no rate for ${withoutRate.join(" and ")}, so the order will show “No rate” there, even when a manager adds one later.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <OrderError
            message={describeOrderError(error, "Not submitted")}
            reloadLabel="Load the latest version"
            onReload={() => {
              changeOpen(false);
              onReload();
            }}
          />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Keep as draft</AlertDialogCancel>
          <Button
            aria-disabled={isPending}
            onClick={() =>
              send(
                { version: order.version },
                {
                  onSuccess: (submitted) => {
                    isSubmitted.current = true;
                    setIsOpen(false);
                    onSubmitted(submitted);
                  },
                },
              )
            }
          >
            {isPending ? "Submitting..." : "Submit order"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
