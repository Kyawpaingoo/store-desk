"use client";

import { Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { BatchError } from "@/components/batches/batch-error";
import { describeWriteError } from "@/components/forms/input-errors";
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
import type { SupplierItemView } from "@/modules/purchasing/supplier";
import { variantName, variantTitle } from "./variant-text";

interface RemoveItemButtonProps {
  item: Pick<SupplierItemView, "id" | "variant">;
  supplierName: string;
  /** The element that gets the focus, because this button is gone afterwards. */
  focusAfterId: string;
}

export function RemoveItemButton({
  item,
  supplierName,
  focusAfterId,
}: RemoveItemButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const isRemoved = useRef(false);
  const { send, clearError, isPending, error } = useWrite({
    url: `/api/supplier-items/${item.id}`,
    method: "DELETE",
  });

  function changeOpen(open: boolean) {
    // Closing now would hide the answer.
    if (isPending) return;
    clearError();
    setIsOpen(open);
  }

  function remove() {
    send(undefined, {
      onSuccess: () => {
        isRemoved.current = true;
        setIsOpen(false);
      },
    });
  }

  return (
    <AlertDialog open={isOpen} onOpenChange={changeOpen}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${variantName(item.variant)}`}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (!isRemoved.current) return;
          event.preventDefault();
          document.getElementById(focusAfterId)?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            Remove {variantName(item.variant)}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {supplierName} will no longer be a supplier of{" "}
            {variantTitle(item.variant)}. Its unit cost, carton size and minimum
            order are lost. Its safety stock and cover days stay.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <BatchError message={describeWriteError(error, "Not removed")} />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel
            aria-disabled={isPending}
            className="aria-disabled:cursor-default aria-disabled:opacity-50"
          >
            Keep item
          </AlertDialogCancel>
          <Button
            variant="destructive"
            aria-disabled={isPending}
            onClick={remove}
          >
            {isPending ? "Removing..." : "Remove"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
