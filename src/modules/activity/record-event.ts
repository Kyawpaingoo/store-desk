import "server-only";
import type { Prisma } from "@/db/generated/client";
import type { ActivityDetails } from "./activity";

type RecordedDetails = Extract<
  ActivityDetails,
  { type: `order_${string}` | "batch_finished_with_conflicts" }
>;

type RecordedEvent = RecordedDetails & {
  /** Null when a supplier replied. */
  actorId: string | null;
  entityId: string;
};

/** Records an event and tells these users about it. Call it in the transaction of the change. */
export async function recordEvent(
  tx: Prisma.TransactionClient,
  { type, data, actorId, entityId }: RecordedEvent,
  userIds: string[] = [],
) {
  const event = await tx.activityEvent.create({
    data: {
      type,
      data,
      actorType: actorId ? "user" : "supplier",
      actorId,
      entityType:
        type === "batch_finished_with_conflicts"
          ? "stock_batch"
          : "purchase_order",
      entityId,
    },
    select: { id: true },
  });
  await tx.notification.createMany({
    data: [...new Set(userIds)].map((userId) => ({ userId, eventId: event.id })),
  });
}
