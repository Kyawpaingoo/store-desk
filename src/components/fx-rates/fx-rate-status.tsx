import {
  CircleCheckIcon,
  ClockIcon,
  HistoryIcon,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { RateStatus } from "./fx-rate-text";

const STATUSES: Record<
  RateStatus,
  { icon: LucideIcon; label: string; className?: string }
> = {
  inUse: { icon: CircleCheckIcon, label: "In use" },
  later: { icon: ClockIcon, label: "Starts later", className: "border-dashed" },
  replaced: {
    icon: HistoryIcon,
    label: "Replaced",
    className: "text-muted-foreground",
  },
};

export function FxRateStatus({ status }: { status: RateStatus }) {
  const { icon: Icon, label, className } = STATUSES[status];

  return (
    <Badge variant="outline" className={className}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}
