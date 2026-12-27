"use client";

import { flushSync } from "react-dom";
import { formatCount } from "@/components/format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useStockEdits, useStockEditsDispatch } from "./stock-edits-provider";

interface DiscardEditsButtonProps {
  /** This button is gone afterwards, so the focus needs another place. */
  onDiscarded: () => void;
}

export function DiscardEditsButton({ onDiscarded }: DiscardEditsButtonProps) {
  const { edits } = useStockEdits();
  const dispatch = useStockEditsDispatch();

  function discard() {
    flushSync(() => dispatch({ type: "discardAll" }));
    onDiscarded();
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost">Discard all</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard {editCount(edits.size)}?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes the edits at every location, and the note. Shopify is
            not changed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={discard}>
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function editCount(count: number) {
  return count === 1 ? "1 edit" : `${formatCount(count)} edits`;
}
