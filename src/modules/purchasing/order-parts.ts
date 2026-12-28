import "server-only";
import type { SupplierReply as Decision } from "@/db/generated/enums";
import type { SupplierReply } from "./purchase-order";

interface StoredReply {
  reply: Decision | null;
  respondedAt: Date | null;
  declineReason: string | null;
}

/** Null while the supplier has not replied. */
export function toReply({
  reply,
  respondedAt,
  declineReason,
}: StoredReply): SupplierReply | null {
  return reply && respondedAt
    ? { decision: reply, reason: declineReason, at: respondedAt.toISOString() }
    : null;
}

export function sum(values: bigint[]) {
  return values.reduce((total, value) => total + value, BigInt(0));
}
