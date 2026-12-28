import "server-only";
import { z } from "zod";
import { prisma } from "@/db/client";
import { activityDetailsSchema } from "./activity";
import { findEventOrders } from "./event-orders";
import {
  NOTIFICATION_TYPES,
  type NotificationList,
  type ReadNotifications,
} from "./notification";

const LISTED = 20;

const typeSchema = z.enum(NOTIFICATION_TYPES);

export async function listNotifications(userId: string): Promise<NotificationList> {
  const [unread, notifications] = await Promise.all([
    prisma.notification.count({ where: { userId, readAt: null } }),
    prisma.notification.findMany({
      where: { userId },
      orderBy: [{ event: { createdAt: "desc" } }, { id: "desc" }],
      take: LISTED,
      select: {
        id: true,
        readAt: true,
        event: {
          select: {
            type: true,
            createdAt: true,
            entityType: true,
            entityId: true,
            actor: { select: { name: true } },
            data: true,
          },
        },
      },
    }),
  ]);
  const orders = await findEventOrders(notifications.map(({ event }) => event));

  return {
    unread,
    items: notifications.map(({ id, readAt, event }) => {
      const { type, entityType, entityId, createdAt, actor } = event;
      const { data } = activityDetailsSchema.parse({ type, data: event.data });
      const order = orders.get(entityId);
      return {
        id,
        type: typeSchema.parse(type),
        createdAt: createdAt.toISOString(),
        read: readAt !== null,
        who: actor?.name ?? order?.supplierName ?? null,
        order: order ? { id: entityId, number: order.number } : null,
        batchId: entityType === "stock_batch" ? entityId : null,
        note: "note" in data ? data.note : null,
        conflicts: "conflicts" in data ? data.conflicts : null,
      };
    }),
  };
}

/** Ignores the notifications of other users. */
export async function markNotificationsRead(
  userId: string,
  { ids, before }: ReadNotifications,
) {
  await prisma.notification.updateMany({
    where: {
      userId,
      readAt: null,
      OR: [
        { id: { in: ids } },
        ...(before ? [{ event: { createdAt: { lt: new Date(before) } } }] : []),
      ],
    },
    data: { readAt: new Date() },
  });
  return listNotifications(userId);
}
