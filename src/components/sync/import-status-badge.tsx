import {
  CircleAlertIcon,
  CircleCheckIcon,
  LoaderCircleIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { SyncProgress } from "@/modules/sync/sync-progress";

const STATUSES = {
  running: { icon: LoaderCircleIcon, label: "Running", className: "" },
  succeeded: { icon: CircleCheckIcon, label: "Succeeded", className: "" },
  failed: {
    icon: CircleAlertIcon,
    label: "Failed",
    className: "border-destructive/40 text-destructive",
  },
};

export function ImportStatusBadge({ status }: Pick<SyncProgress, "status">) {
  const { icon: Icon, label, className } = STATUSES[status];

  return (
    <Badge variant="outline" className={className}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}
