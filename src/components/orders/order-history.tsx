import { CircleCheckIcon, CircleXIcon } from "lucide-react";
import { DateTime } from "@/components/date-time";
import type { PurchaseOrderView } from "@/modules/purchasing/purchase-order";

interface HistoryEntry {
  isPositive: boolean;
  text: string;
  note: string | null;
  at: string;
}

const DECISION_TEXT = { approved: "Approved", rejected: "Rejected" };
const REPLY_TEXT = { accepted: "Accepted", declined: "Declined" };

/** The newest first. A supplier replies after every decision, because the order is sent by then. */
function listHistory({
  decisions,
  reply,
  supplierName,
}: PurchaseOrderView): HistoryEntry[] {
  const history = decisions.map(({ decision, by, note, at }) => ({
    isPositive: decision === "approved",
    text: `${DECISION_TEXT[decision]} by ${by}`,
    note,
    at,
  }));
  if (!reply) return history;
  return [
    {
      isPositive: reply.decision === "accepted",
      text: `${REPLY_TEXT[reply.decision]} by the supplier, ${supplierName}`,
      note: reply.reason,
      at: reply.at,
    },
    ...history,
  ];
}

export function OrderHistory({ order }: { order: PurchaseOrderView }) {
  const history = listHistory(order);
  if (history.length === 0) return null;

  return (
    <section aria-label="Decisions" className="flex flex-col gap-2 text-sm">
      <h2 className="font-medium">Decisions</h2>
      <ol className="divide-y rounded-lg border">
        {history.map((entry) => {
          const Icon = entry.isPositive ? CircleCheckIcon : CircleXIcon;
          return (
            <li key={entry.at} className="flex gap-2 px-3 py-2">
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0">
                <p className="wrap-anywhere">
                  <span className="font-medium">{entry.text}</span>{" "}
                  <span className="text-muted-foreground tabular-nums">
                    <DateTime iso={entry.at} />
                  </span>
                </p>
                {entry.note && (
                  <p className="wrap-anywhere whitespace-pre-line text-muted-foreground">
                    {entry.note}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The reason why the order came back, where the user sees it first. */
export function OrderReturned({ order }: { order: PurchaseOrderView }) {
  const isRejected =
    order.status === "draft" && order.decisions.at(0)?.decision === "rejected";
  if (!isRejected && order.status !== "declined") return null;
  const newest = listHistory(order).at(0);
  if (!newest) return null;

  return (
    <section
      aria-label={isRejected ? "Rejected" : "Declined"}
      className="flex gap-2 rounded-lg border border-destructive/40 p-3 text-sm"
    >
      <CircleXIcon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-destructive"
      />
      <div className="min-w-0">
        <h2 className="font-medium wrap-anywhere">{newest.text}</h2>
        {newest.note && (
          <p className="wrap-anywhere whitespace-pre-line">{newest.note}</p>
        )}
        <p className="text-muted-foreground">
          {isRejected
            ? "Change the order, then submit it again."
            : "This order is closed. Create a new one on the Reorder page if you still need the items."}
        </p>
      </div>
    </section>
  );
}
