import { TriangleAlertIcon, XIcon } from "lucide-react";
import { formatCount } from "@/components/format";
import { StockStatusBadge } from "@/components/stock/stock-status-badge";
import { describeRow } from "@/components/stock/stock-row";
import {
  formatDifference,
  formatVariant,
} from "@/components/stock/stock-format";
import type { EditProblem } from "@/components/stock/stock-edits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReviewLine } from "./review-lines";

const PROBLEMS: Record<EditProblem, string> = {
  deleted: "Deleted in Shopify",
  notTracked: "No longer tracked",
  notStocked: "No longer stocked here",
  locationGone: "Location not available",
};

const CELL = "border-b px-3 py-1.5 align-top max-sm:px-1.5";
const NUMBER = "text-right tabular-nums";

interface ReviewTableProps {
  lines: ReviewLine[];
  onRemove: (index: number) => void;
}

export function ReviewTable({ lines, onRemove }: ReviewTableProps) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table
        aria-label="Changes"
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
            <th scope="col" className="text-right">
              <span className="max-sm:hidden">Difference</span>
              <span className="sm:hidden">+/−</span>
            </th>
            <th scope="col" className="max-sm:hidden">
              Shopify
            </th>
            <th scope="col">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <ReviewRow
              key={line.key}
              line={line}
              onRemove={() => onRemove(index)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReviewRow({
  line,
  onRemove,
}: {
  line: ReviewLine;
  onRemove: () => void;
}) {
  const { row, fromQuantity, toQuantity } = line.edit;
  const variant = formatVariant(row);

  return (
    <tr className="*:border-b last:*:border-b-0 hover:bg-muted/50">
      <th scope="row" className={cn(CELL, "text-left font-normal")}>
        <span className="font-medium">{row.productTitle}</span>
        {variant && (
          <span className="block text-muted-foreground">{variant}</span>
        )}
        <span className="block text-xs break-all text-muted-foreground sm:hidden">
          {row.sku || "No SKU"}
          <span className="block">{line.locationName}</span>
        </span>
        <span className="mt-1 block sm:hidden">
          <LineStatus line={line} />
        </span>
      </th>
      <td className={cn(CELL, "max-sm:hidden")}>
        {row.sku || <span className="text-muted-foreground">No SKU</span>}
      </td>
      <td className={cn(CELL, "max-sm:hidden")}>{line.locationName}</td>
      <td className={cn(CELL, NUMBER)}>{formatCount(fromQuantity)}</td>
      <td className={cn(CELL, NUMBER, "font-semibold")}>
        {formatCount(toQuantity)}
      </td>
      <td className={cn(CELL, NUMBER)}>{formatDifference(line.difference)}</td>
      <td className={cn(CELL, "max-sm:hidden")}>
        <LineStatus line={line} />
      </td>
      <td className={cn(CELL, "text-right")}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${describeRow(row)} at ${line.locationName}`}
          data-remove-line
          onClick={onRemove}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </td>
    </tr>
  );
}

function LineStatus({ line }: { line: ReviewLine }) {
  const { problem, isChanged, edit } = line;

  if (problem) {
    return (
      <span className="flex flex-col gap-0.5">
        <Badge
          variant="outline"
          className="border-destructive/40 text-destructive"
        >
          <TriangleAlertIcon aria-hidden="true" />
          {PROBLEMS[problem]}
        </Badge>
        <span className="text-xs text-muted-foreground">Cannot be saved</span>
      </span>
    );
  }
  if (isChanged && edit.row.available !== null) {
    return (
      <StockStatusBadge
        status="changed"
        detail={formatCount(edit.row.available)}
      />
    );
  }
  return <span className="text-muted-foreground">No newer number</span>;
}
