import { formatCount } from "@/components/format";
import { formatVariant } from "@/components/stock/stock-format";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { StockBatchLineView } from "@/modules/stock-batches/stock-batch";
import { BatchLineStatus } from "./batch-line-status";

const CELL = "border-b px-3 py-1.5 align-top max-sm:px-1.5";
const NUMBER = "text-right tabular-nums";

interface BatchTableProps {
  lines: StockBatchLineView[];
  /** Null when lines cannot be retried now. */
  onRetry: ((lineId: string) => void) | null;
}

export function BatchTable({ lines, onRetry }: BatchTableProps) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table
        aria-label="Saved changes"
        className="w-full border-separate border-spacing-0 text-sm"
      >
        <thead className="bg-muted text-left">
          <tr className="*:h-9 *:border-b *:px-3 *:font-medium max-sm:*:px-1.5">
            <th scope="col">Product</th>
            <th scope="col" className="max-sm:hidden">
              SKU
            </th>
            <th scope="col" className="max-sm:hidden">
              Location
            </th>
            <th scope="col" className="text-right">
              Old
            </th>
            <th scope="col" className="text-right">
              New
            </th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <BatchRow key={line.id} line={line} onRetry={onRetry} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BatchRow({
  line,
  onRetry,
}: { line: StockBatchLineView } & Pick<BatchTableProps, "onRetry">) {
  const variant = formatVariant(line);
  const sku = line.sku || "No SKU";

  return (
    <tr className="hover:bg-muted/50">
      <th scope="row" className={cn(CELL, "text-left font-normal")}>
        <span className="font-medium">{line.productTitle}</span>
        {variant && (
          <span className="block text-muted-foreground">{variant}</span>
        )}
        <span className="block text-xs break-all text-muted-foreground sm:hidden">
          {sku}
          <span className="block">{line.locationName}</span>
        </span>
      </th>
      <td className={cn(CELL, "max-sm:hidden")}>{sku}</td>
      <td className={cn(CELL, "max-sm:hidden")}>{line.locationName}</td>
      <td className={cn(CELL, NUMBER)}>{formatCount(line.fromQuantity)}</td>
      <td className={cn(CELL, NUMBER, "font-semibold")}>
        {formatCount(line.toQuantity)}
      </td>
      <td className={CELL}>
        <div className="flex flex-wrap items-start gap-2">
          <BatchLineStatus line={line} />
          {onRetry && line.status === "failed" && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`Retry ${line.sku || line.productTitle} at ${line.locationName}`}
              onClick={() => onRetry(line.id)}
            >
              Retry
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}
