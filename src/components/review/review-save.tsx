import { BatchError } from "@/components/batches/batch-error";
import { describeBatchError } from "@/components/batches/batch-progress";
import { formatCount } from "@/components/format";
import { Button } from "@/components/ui/button";
import { useSaveStock } from "@/hooks/use-save-stock";
import { useCheckStockNow } from "@/hooks/use-stock-check";
import { linesToSave, type ReviewLine } from "./review-lines";

interface ReviewSaveProps {
  lines: ReviewLine[];
  note: string;
}

export function ReviewSave({ lines, note }: ReviewSaveProps) {
  const { saveStock, isPending, error } = useSaveStock();
  const checkStockNow = useCheckStockNow();
  const ready = linesToSave(lines);
  const blocked = lines.filter(({ problem }) => problem !== null).length;
  const later = lines.length - blocked - ready.length;

  function save() {
    if (ready.length === 0) return;
    // Marks the lines that the server is about to refuse.
    checkStockNow();
    saveStock(ready, note);
  }

  return (
    <div className="flex max-w-xl flex-col items-start gap-2 text-sm">
      <Button aria-disabled={isPending || ready.length === 0} onClick={save}>
        {isPending
          ? "Saving..."
          : `Save ${formatCount(ready.length)} ${ready.length === 1 ? "change" : "changes"} to Shopify`}
      </Button>
      {blocked > 0 && (
        <p className="text-muted-foreground tabular-nums">
          {formatCount(blocked)} {blocked === 1 ? "line" : "lines"} cannot be
          saved and will stay on this page.
        </p>
      )}
      {later > 0 && (
        <p className="text-muted-foreground tabular-nums">
          One save holds {formatCount(ready.length)} changes. The other{" "}
          {formatCount(later)} stay on this page for the next one.
        </p>
      )}
      {error && !isPending && (
        <BatchError message={describeBatchError(error, "Could not save")} />
      )}
    </div>
  );
}
