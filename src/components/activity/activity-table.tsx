import Link from "next/link";
import { DateTime } from "@/components/date-time";
import type { ActivityEntry } from "@/modules/activity/activity";
import { detailsText, TYPE_TEXT } from "./activity-text";

export function ActivityTable({ entries }: { entries: ActivityEntry[] }) {
  return (
    <div className="shrink-0 overflow-x-auto rounded-lg border">
      <table aria-label="Activity" className="w-full text-left text-sm">
        <thead className="border-b bg-muted/50 text-muted-foreground">
          <tr>
            {["When", "Who", "What", "Item", "Details"].map((label) => (
              <th key={label} scope="col" className="px-3 py-2 font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {entries.map((entry) => (
            <ActivityRow key={entry.id} entry={entry} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActivityRow({ entry }: { entry: ActivityEntry }) {
  const { createdAt, who, details, variant, locationName, batchId, order } =
    entry;

  return (
    <tr className="align-top">
      <td className="px-3 py-2 whitespace-nowrap tabular-nums">
        <DateTime iso={createdAt} />
      </td>
      <td className="px-3 py-2">{who}</td>
      <td className="px-3 py-2 whitespace-nowrap">{TYPE_TEXT[details.type]}</td>
      <td className="px-3 py-2">
        {variant && (
          <>
            <span className="font-medium">{variant.sku || "No SKU"}</span>{" "}
            <span className="text-muted-foreground">
              {[variant.productTitle, variant.variantTitle, locationName]
                .filter(Boolean)
                .join(", ")}
            </span>
          </>
        )}
        {order && (
          <Link
            href={`/orders/${order.id}`}
            className="font-medium whitespace-nowrap underline underline-offset-4"
          >
            {order.number}
          </Link>
        )}
      </td>
      <td className="px-3 py-2">
        {detailsText(details)}
        {batchId && (
          <>
            {" "}
            <Link
              href={`/batches/${batchId}`}
              className="whitespace-nowrap underline underline-offset-4"
            >
              Open save
            </Link>
          </>
        )}
      </td>
    </tr>
  );
}
