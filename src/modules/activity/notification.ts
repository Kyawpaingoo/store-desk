import { z } from "zod";

export const NOTIFICATION_TYPES = [
  "order_submitted",
  "order_approved",
  "order_rejected",
  "order_accepted",
  "order_declined",
  "batch_finished_with_conflicts",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const readNotificationsSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(100),
  /** Also marks every notification from before this time. */
  before: z.iso.datetime().optional(),
});

export type ReadNotifications = z.infer<typeof readNotificationsSchema>;

export interface NotificationView {
  id: string;
  type: NotificationType;
  /** ISO 8601 in UTC. */
  createdAt: string;
  read: boolean;
  /** The supplier's name when a supplier replied. */
  who: string | null;
  order: { id: string; number: string } | null;
  batchId: string | null;
  /** The note of the user, or the reason of the supplier. */
  note: string | null;
  conflicts: number | null;
}

/** The answer of GET /api/notifications and POST /api/notifications/read. */
export interface NotificationList {
  unread: number;
  /** The newest 20. */
  items: NotificationView[];
}
