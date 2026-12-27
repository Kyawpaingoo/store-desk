"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatCount } from "@/components/format";
import { Button } from "@/components/ui/button";
import { DiscardEditsButton } from "./discard-edits-button";
import { useStockEdits } from "./stock-edits-provider";
import { useCheckStockNow, useStockCheckError } from "@/hooks/use-stock-check";
import { isRefused } from "./stock-check";

interface StockListHeaderProps {
  status: string;
  onDiscarded: () => void;
}

export function StockListHeader({ status, onDiscarded }: StockListHeaderProps) {
  const { edits } = useStockEdits();
  const checkError = useStockCheckError();
  const checkNow = useCheckStockNow();
  const searchParams = useSearchParams();

  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
      <p
        role="status"
        className="min-h-5 text-sm text-muted-foreground tabular-nums"
      >
        {status}
      </p>
      {checkError && !isRefused(checkError) && (
        <p className="text-sm text-muted-foreground">
          Could not check for new numbers. The next try is in a few seconds.
        </p>
      )}
      {edits.size > 0 && (
        <div className="ml-auto flex items-center gap-2">
          <DiscardEditsButton onDiscarded={onDiscarded} />
          <Button asChild>
            <Link
              href={{ pathname: "/review", search: searchParams.toString() }}
              onClick={checkNow}
              className="tabular-nums"
            >
              Review changes ({formatCount(edits.size)})
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
