import { formatCount } from "@/components/format";
import { Button } from "@/components/ui/button";
import { GRID_PAGE_SIZE } from "./stock-view";

interface StockPagerProps {
  label?: string;
  page: number;
  pageCount: number;
  rowCount: number;
  onPageChange: (page: number) => void;
}

export function StockPager({
  label = "Stock pages",
  page,
  pageCount,
  rowCount,
  onPageChange,
}: StockPagerProps) {
  const first = (page - 1) * GRID_PAGE_SIZE + 1;
  const last = Math.min(page * GRID_PAGE_SIZE, rowCount);

  return (
    <nav
      aria-label={label}
      className="flex items-center gap-3 text-sm tabular-nums max-sm:justify-between"
    >
      <PageButton
        label="Previous"
        isDisabled={page === 1}
        onClick={() => onPageChange(page - 1)}
      />
      <p aria-live="polite" className="max-sm:text-center">
        Page {formatCount(page)} of {formatCount(pageCount)}
        <span className="text-muted-foreground max-sm:block">
          {" "}
          ({formatCount(first)} to {formatCount(last)} of{" "}
          {formatCount(rowCount)} rows)
        </span>
      </p>
      <PageButton
        label="Next"
        isDisabled={page === pageCount}
        onClick={() => onPageChange(page + 1)}
      />
    </nav>
  );
}

interface PageButtonProps {
  label: string;
  isDisabled: boolean;
  onClick: () => void;
}

/** A `disabled` button would lose the focus on the first and the last page. */
function PageButton({ label, isDisabled, onClick }: PageButtonProps) {
  return (
    <Button
      variant="outline"
      aria-disabled={isDisabled}
      className="aria-disabled:cursor-default aria-disabled:opacity-50"
      onClick={isDisabled ? undefined : onClick}
    >
      {label}
    </Button>
  );
}
