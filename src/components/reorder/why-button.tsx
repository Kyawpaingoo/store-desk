"use client";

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
import { variantName, variantTitle } from "@/components/suppliers/variant-text";
import type { VariantLabel } from "@/modules/purchasing/supplier";
import type { ReorderCalculated } from "@/modules/reorder";
import { explainReorder } from "./explain-reorder";

interface WhyButtonProps {
  variant: VariantLabel;
  calculation: ReorderCalculated;
  /** Where the numbers come from, for example the days of the sales. */
  source: string;
}

export function WhyButton({ variant, calculation, source }: WhyButtonProps) {
  const name = variantName(variant);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          aria-label={`Why this number? ${name}`}
        >
          Why?
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>Why this number?</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {name}, {variantTitle(variant)}. {source}
          </DialogDescription>
        </DialogHeader>
        <ol className="divide-y rounded-lg border">
          {explainReorder(calculation).map(({ label, formula, result }) => (
            <li
              key={label}
              className="flex items-start justify-between gap-4 px-3 py-2 last:bg-muted"
            >
              <div>
                <p className="font-medium">{label}</p>
                <p className="text-muted-foreground tabular-nums">{formula}</p>
              </div>
              <p className="shrink-0 font-medium tabular-nums max-sm:max-w-24 max-sm:text-right">
                {result}
              </p>
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground">
          Drafts and submitted orders are not counted as on order. They count
          once a manager approves them.
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Close</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
