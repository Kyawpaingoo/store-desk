import Link from "next/link";
import {
  CheckCheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { formatCount } from "@/components/format";
import { Badge } from "@/components/ui/badge";
import type { StockBatchLineView } from "@/modules/stock-batches/stock-batch";

const STATUSES = {
  pending: { icon: ClockIcon, label: "Waiting", className: "" },
  sending: { icon: LoaderCircleIcon, label: "Sending", className: "" },
  applied: { icon: CircleCheckIcon, label: "Saved in Shopify", className: "" },
  conflict: {
    icon: TriangleAlertIcon,
    label: "Conflict",
    className: "border-foreground bg-foreground text-background",
  },
  failed: {
    icon: CircleAlertIcon,
    label: "Failed",
    className: "border-destructive/40 text-destructive",
  },
  resolved: { icon: CheckCheckIcon, label: "Resolved", className: "" },
};

export function BatchLineStatus({ line }: { line: StockBatchLineView }) {
  const { icon: Icon, label, className } = STATUSES[line.status];

  return (
    <span className="flex flex-col items-start gap-0.5">
      <Badge variant="outline" className={className}>
        <Icon aria-hidden="true" />
        {label}
      </Badge>
      {line.status === "conflict" && line.shopifyQuantity !== null && (
        <span className="text-xs text-muted-foreground">
          Shopify has {formatCount(line.shopifyQuantity)}. It was not changed.
        </span>
      )}
      {line.status === "resolved" && <ResolutionText line={line} />}
      {line.problem && (
        <span className="max-w-80 text-xs text-muted-foreground">
          {line.problem}
        </span>
      )}
    </span>
  );
}

function ResolutionText({
  line: { replacement, shopifyQuantity },
}: {
  line: StockBatchLineView;
}) {
  const kept = formatCount(shopifyQuantity ?? 0);
  if (!replacement) {
    return (
      <span className="text-xs text-muted-foreground">
        Shopify’s {kept} was kept.
      </span>
    );
  }

  const { batchId, toQuantity, status } = replacement;
  const isDone = status === "applied";
  return (
    <span className="text-xs text-muted-foreground">
      {isDone
        ? `Changed from ${kept} to ${formatCount(toQuantity)}. `
        : `${formatCount(toQuantity)} is not saved yet. `}
      <Link
        href={`/batches/${batchId}`}
        className="text-foreground underline underline-offset-4"
      >
        {isDone ? "See the save" : "Open the new save"}
      </Link>
    </span>
  );
}
