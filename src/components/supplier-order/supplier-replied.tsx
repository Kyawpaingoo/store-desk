import { CircleCheckIcon, CircleXIcon } from "lucide-react";
import type { Ref } from "react";
import { DateTime } from "@/components/date-time";
import type { SupplierReply } from "@/modules/purchasing/purchase-order";

interface SupplierRepliedProps {
  ref: Ref<HTMLElement>;
  reply: SupplierReply;
  /** True when the user has just sent another answer, which did not count. */
  isLate: boolean;
}

export function SupplierReplied({ ref, reply, isLate }: SupplierRepliedProps) {
  const isAccepted = reply.decision === "accepted";
  const Icon = isAccepted ? CircleCheckIcon : CircleXIcon;

  return (
    <section
      ref={ref}
      aria-label="Your answer"
      tabIndex={-1}
      className="flex gap-2 rounded-lg border p-4 text-sm outline-foreground focus-visible:outline-2"
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        <h2 className="font-medium">
          {isAccepted ? "Order accepted" : "Order declined"}
        </h2>
        {reply.reason && (
          <p className="wrap-anywhere whitespace-pre-line">{reply.reason}</p>
        )}
        <p className="text-muted-foreground tabular-nums">
          Answered <DateTime iso={reply.at} />.{" "}
          {isLate
            ? "This order already had this answer, so your new one was not saved."
            : "The store can see it."}{" "}
          Contact the store if something has to change.
        </p>
      </div>
    </section>
  );
}
