import { formatCount } from "@/components/format";
import type { StockSave } from "./review-lines";

interface ReviewSaveProps {
  save: StockSave;
  lineCount: number;
}

export function ReviewSave({ save, lineCount }: ReviewSaveProps) {
  const ready = save.lines.length;
  const blocked = lineCount - ready;

  return (
    <div className="flex max-w-xl flex-col gap-1 rounded-lg border border-dashed p-4 text-sm">
      <h2 className="font-medium">Saving is not available yet</h2>
      <p className="text-muted-foreground tabular-nums">
        Nothing was sent to Shopify. {formatCount(ready)}{" "}
        {ready === 1 ? "line is" : "lines are"} ready to save
        {blocked > 0 && `, and ${formatCount(blocked)} cannot be saved`}. Your
        edits stay in this browser tab until you close or reload it.
      </p>
    </div>
  );
}
