import type { ReactNode } from "react";
import type { SupplierSummary } from "@/modules/purchasing/supplier";
import { NotSet } from "./not-set";
import { formatDays } from "./supplier-text";

export function SupplierFacts({ supplier }: { supplier: SupplierSummary }) {
  const { email, currency, leadTimeDays } = supplier;

  return (
    <div className="flex flex-col gap-3 text-sm">
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        <Fact label="Email">
          {email ?? <span className="text-muted-foreground">No email</span>}
        </Fact>
        <Fact label="Currency">{currency}</Fact>
        <Fact label="Lead time">
          {leadTimeDays === null ? <NotSet /> : formatDays(leadTimeDays)}
        </Fact>
      </dl>
      {leadTimeDays === null && (
        <p>
          The lead time is not set. The reorder page needs it to suggest a
          quantity for the items of this supplier.
        </p>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="wrap-anywhere tabular-nums">{children}</dd>
    </div>
  );
}
