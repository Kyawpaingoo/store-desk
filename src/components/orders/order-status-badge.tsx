import {
  BanIcon,
  CircleCheckIcon,
  CircleXIcon,
  FilePenIcon,
  HourglassIcon,
  PackageCheckIcon,
  SendIcon,
  ThumbsUpIcon,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { PurchaseOrderStatus } from "@/modules/purchasing/purchase-order";

const STATUSES: Record<
  PurchaseOrderStatus,
  { icon: LucideIcon; label: string; className?: string }
> = {
  draft: { icon: FilePenIcon, label: "Draft", className: "border-dashed" },
  submitted: { icon: HourglassIcon, label: "Submitted" },
  approved: { icon: ThumbsUpIcon, label: "Approved" },
  sent: { icon: SendIcon, label: "Sent" },
  accepted: { icon: CircleCheckIcon, label: "Accepted" },
  declined: {
    icon: CircleXIcon,
    label: "Declined",
    className: "border-destructive/40 text-destructive",
  },
  received: { icon: PackageCheckIcon, label: "Received" },
  cancelled: {
    icon: BanIcon,
    label: "Cancelled",
    className: "text-muted-foreground",
  },
};

export function OrderStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  const { icon: Icon, label, className } = STATUSES[status];

  return (
    <Badge variant="outline" className={className}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}
