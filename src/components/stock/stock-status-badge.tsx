import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleSlashIcon,
  MapPinOffIcon,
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
  notTracked: {
    icon: CircleSlashIcon,
    className: "border-dashed text-muted-foreground",
  },
  notStocked: {
    icon: MapPinOffIcon,
    className: "border-dashed text-muted-foreground",
  },
};

export function StockStatusBadge({ status }: { status: StockStatus }) {
  const { icon: Icon, className } = STYLES[status];

  return (
    <Badge variant="outline" className={cn("bg-background", className)}>
      <Icon aria-hidden="true" />
      {STOCK_STATUS_LABELS[status]}
    </Badge>
  );
}
