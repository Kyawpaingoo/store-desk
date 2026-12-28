import { countText } from "@/components/reorder/count-text";
import type {
  NotificationType,
  NotificationView,
} from "@/modules/activity/notification";

const ORDER_VERBS: Record<
  Exclude<NotificationType, "batch_finished_with_conflicts">,
  string
> = {
  order_submitted: "submitted",
  order_approved: "approved",
  order_rejected: "rejected",
  order_accepted: "accepted",
  order_declined: "declined",
};

export function notificationText({
  type,
  who,
  order,
  conflicts,
}: NotificationView) {
  if (type === "batch_finished_with_conflicts") {
    return `Your save finished with ${countText(conflicts ?? 0, "conflict")}`;
  }
  const text = `${who ?? "Somebody"} ${ORDER_VERBS[type]} ${order?.number ?? "an order"}`;
  return type === "order_submitted" ? `${text} for approval` : text;
}

/** The page that shows it. Null when there is none. */
export function notificationPath({ order, batchId }: NotificationView) {
  if (order) return `/orders/${order.id}` as const;
  return batchId ? (`/batches/${batchId}` as const) : null;
}
