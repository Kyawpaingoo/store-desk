import type { ReactNode } from "react";
import type {
  PurchaseOrderDetails,
  PurchaseOrderStatus,
} from "@/modules/purchasing/purchase-order";
import type { OrderAmounts } from "./order-draft";
import { Amount } from "./order-lines";

interface OrderTotalsProps {
  currency: PurchaseOrderDetails["currency"];
  status: PurchaseOrderStatus;
  /** What the percentage was, next to the duty. Null while it cannot be used. */
  dutyPercent: string | null;
  amounts: OrderAmounts | null;
  /** From the saved order, for the rates while a typed value cannot be used. */
  converted: PurchaseOrderDetails["converted"];
}

export function OrderTotals({
  currency,
  status,
  dutyPercent,
  amounts,
  converted,
}: OrderTotalsProps) {
  return (
    <section aria-label="Total" className="w-full max-w-sm text-sm">
      <dl className="flex flex-col gap-1.5 rounded-lg border p-3 tabular-nums">
        <TotalRow label="Line totals">
          <Amount value={amounts?.subtotal} />
        </TotalRow>
        <TotalRow label="Freight">
          <Amount value={amounts?.freight} />
        </TotalRow>
        <TotalRow label={dutyPercent ? `Duty at ${dutyPercent}%` : "Duty"}>
          <Amount value={amounts?.duty} />
        </TotalRow>
        <TotalRow label="Order total" isTotal>
          {currency} <Amount value={amounts?.total} />
        </TotalRow>
        {(amounts?.converted ?? converted).map(({ currency: other, rate, amount }) => (
          <TotalRow
            key={other}
            label={rate ? `In ${other}, at ${rate}` : `In ${other}`}
          >
            {rate === null ? (
              <span className="text-muted-foreground">No rate</span>
            ) : (
              <>
                {other}{" "}
                <Amount value={amounts ? (amount ?? undefined) : undefined} />
              </>
            )}
          </TotalRow>
        ))}
      </dl>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {status === "draft"
          ? "Converted with the exchange rates of now."
          : "Converted with the exchange rates that were saved with the order."}
      </p>
    </section>
  );
}

interface TotalRowProps {
  label: string;
  isTotal?: boolean;
  children: ReactNode;
}

function TotalRow({ label, isTotal = false, children }: TotalRowProps) {
  return (
    <div
      className={`flex justify-between gap-4 ${isTotal ? "border-t pt-1.5 font-semibold" : ""}`}
    >
      <dt className={isTotal ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
