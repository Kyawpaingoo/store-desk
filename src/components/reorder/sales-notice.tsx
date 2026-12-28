import { DateTime } from "@/components/date-time";
import { Message } from "@/components/message";
import type { SalesStatus } from "@/modules/sync/sales-status";
import { formatDays } from "./sales-text";

export function SalesNotice({ sales }: { sales: SalesStatus }) {
  const { lastSuccess, lastFailure } = sales;

  return (
    <>
      {lastSuccess && (
        <p className="text-sm text-muted-foreground tabular-nums">
          Sales of {formatDays(lastSuccess)}, read{" "}
          <DateTime iso={lastSuccess.finishedAt} />.
        </p>
      )}
      {!lastSuccess && (
        <Message
          title="Sales are not known yet"
          text="StockDesk has not read any orders from Shopify. A suggestion counts the safety stock only, so the real need can be higher. Sales are read once a day."
        />
      )}
      {lastFailure && (
        <Message
          title={
            lastSuccess
              ? "The last sales update failed, so these sales are older"
              : "The last try to read the sales failed"
          }
          text={lastFailure.message}
        >
          <p className="text-sm text-muted-foreground tabular-nums">
            Failed <DateTime iso={lastFailure.finishedAt} />
          </p>
        </Message>
      )}
    </>
  );
}
