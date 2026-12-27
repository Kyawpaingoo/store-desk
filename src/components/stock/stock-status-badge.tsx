import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleSlashIcon,
  MapPinOffIcon,
  PencilIcon,
  Trash2Icon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { STOCK_STATUS_LABELS, type StockStatus } from "./stock-format";

const STYLES: Record<StockStatus, { icon: LucideIcon; className: string }> = {
  inStock: { icon: CircleCheckIcon, className: "text-foreground" },
  outOfStock: {
    icon: CircleAlertIcon,
    className: "border-destructive/40 text-destructive",
  },
  deleted: {
    icon: Trash2Icon,
    className: "border-destructive/40 text-destructive",
  },
  edited: { icon: PencilIcon, className: "border-foreground/40" },
  changed: {
    icon: TriangleAlertIcon,
    className: "border-foreground bg-foreground text-background",
  },
  notTracked: {
    icon: CircleSlashIcon,
    className: "border-dashed text-muted-foreground",
  },
  notStocked: {
    icon: MapPinOffIcon,
    className: "border-dashed text-muted-foreground",
  },
};

interface StockStatusBadgeProps {
  status: StockStatus;
  /** For example, the new number after "Changed in Shopify". */
  detail?: string;
}

export function StockStatusBadge({ status, detail }: StockStatusBadgeProps) {
  const { icon: Icon, className } = STYLES[status];

  return (
    <Badge variant="outline" className={cn("bg-background", className)}>
      <Icon aria-hidden="true" />
      {STOCK_STATUS_LABELS[status]}
      {detail && `: ${detail}`}
    </Badge>
  );
}
