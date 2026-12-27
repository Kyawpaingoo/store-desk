import { useRef } from "react";
import { formatCount } from "@/components/format";
import { StockActionButton, type StockAction } from "./stock-action-button";
import { describeStockError } from "./stock-error";

export interface LoadMoreResult {
  hasNextPage: boolean;
  error: Error | null;
}

interface StockGridFooterProps {
  rowCount: number;
  hasMore: boolean;
  isLoading: boolean;
  error: Error | null;
  onLoadMore: () => Promise<LoadMoreResult>;
  onRestart: () => void;
}

export function StockGridFooter({
  rowCount,
  hasMore,
  isLoading,
  error,
  onLoadMore,
  onRestart,
}: StockGridFooterProps) {
  const footerRef = useRef<HTMLDivElement>(null);

  const message = !isLoading && error ? describeStockError(error) : null;
  const action = isLoading ? "loadMore" : footerAction(hasMore, error);

  async function loadMore() {
    const result = await onLoadMore();
    if (footerAction(result.hasNextPage, result.error) !== "none") return;

    // The button is about to go, or has just gone and left the focus on the body.
    const footer = footerRef.current;
    const focused = document.activeElement;
    if (footer?.contains(focused) || focused === document.body) footer?.focus();
  }

  return (
    <div
      ref={footerRef}
      tabIndex={-1}
      className="sticky left-0 flex min-h-12 w-fit items-center gap-3 px-3 py-2 text-sm text-muted-foreground outline-foreground focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      {message && (
        <p role="alert">
          <span className="font-medium text-destructive">{message.title}.</span>{" "}
          {message.text}
        </p>
      )}
      <StockActionButton
        action={action}
        isLoading={isLoading}
        onLoad={() => void loadMore()}
        onRestart={onRestart}
      />
      {action === "none" && !message && (
        <p className="tabular-nums">End of list. {formatCount(rowCount)} rows.</p>
      )}
    </div>
  );
}

function footerAction(hasMore: boolean, error: Error | null): StockAction {
  if (error) return describeStockError(error).action;
  return hasMore ? "loadMore" : "none";
}
