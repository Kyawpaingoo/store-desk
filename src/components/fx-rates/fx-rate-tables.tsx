import type { ReactNode } from "react";
import { DateTime } from "@/components/date-time";
import { Message } from "@/components/message";
import type { FxRates } from "@/modules/purchasing/fx-rate";
import { FxRateStatus } from "./fx-rate-status";
import { formatRate, listPairs, rateStatus } from "./fx-rate-text";

const CELL = "px-3 py-2 max-sm:px-2";

export function CurrentRates({ current }: Pick<FxRates, "current">) {
  return (
    <RateTable title="Current rates" columns={["Pair", "Rate", "Since"]}>
      {listPairs(current).map(({ from, to, rate }) => (
        <tr key={`${from}-${to}`}>
          <th scope="row" className={`${CELL} font-medium whitespace-nowrap`}>
            {from} to {to}
          </th>
          <td className={`${CELL} tabular-nums`}>
            {rate ? (
              formatRate(rate)
            ) : (
              <span className="text-muted-foreground">No rate</span>
            )}
          </td>
          <td className={`${CELL} tabular-nums`}>
            {rate && <DateTime iso={rate.effectiveAt} />}
          </td>
        </tr>
      ))}
    </RateTable>
  );
}

export function RateHistory({ current, history }: FxRates) {
  if (history.length === 0) {
    return (
      <Message
        title="No rates entered yet"
        text="Every rate that a manager enters stays in the list here."
      />
    );
  }

  return (
    <RateTable
      title="History"
      columns={["Rate", "Starts", "Status", "Entered by"]}
    >
      {history.map((rate) => (
        <tr key={rate.id}>
          <th
            scope="row"
            className={`${CELL} font-normal whitespace-nowrap tabular-nums`}
          >
            {formatRate(rate)}
          </th>
          <td className={`${CELL} whitespace-nowrap tabular-nums`}>
            <DateTime iso={rate.effectiveAt} />
          </td>
          <td className={CELL}>
            <FxRateStatus status={rateStatus(rate, current)} />
          </td>
          <td className={CELL}>{rate.enteredBy}</td>
        </tr>
      ))}
    </RateTable>
  );
}

interface RateTableProps {
  title: string;
  columns: string[];
  children: ReactNode;
}

function RateTable({ title, columns, children }: RateTableProps) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">{title}</h2>
      <div className="overflow-x-auto rounded-lg border">
        <table aria-label={title} className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-muted-foreground">
            <tr>
              {columns.map((label) => (
                <th
                  key={label}
                  scope="col"
                  className={`${CELL} font-medium whitespace-nowrap`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">{children}</tbody>
        </table>
      </div>
    </section>
  );
}
