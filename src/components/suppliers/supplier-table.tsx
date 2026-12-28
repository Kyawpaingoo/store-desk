import Link from "next/link";
import { formatCount } from "@/components/format";
import { Message } from "@/components/message";
import type { SupplierSummary } from "@/modules/purchasing/supplier";
import { NotSet } from "./not-set";
import { formatDays } from "./supplier-text";

const CELL = "px-3 py-2 max-sm:px-2";
const NUMBER = "text-right tabular-nums";

interface SupplierTableProps {
  suppliers: SupplierSummary[];
  isManager: boolean;
}

export function SupplierTable({ suppliers, isManager }: SupplierTableProps) {
  if (suppliers.length === 0) {
    return (
      <Message
        title="No suppliers yet"
        text={
          isManager
            ? "Add the first supplier, then the items it sells. The reorder page uses them to suggest orders."
            : "Suppliers appear here after a manager adds them."
        }
      />
    );
  }

  return (
    <div className="shrink-0 overflow-x-auto rounded-lg border">
      <table aria-label="Suppliers" className="w-full text-left text-sm">
        <thead className="border-b bg-muted/50 text-muted-foreground">
          <tr className="*:px-3 *:py-2 *:font-medium max-sm:*:px-2">
            <th scope="col">Name</th>
            <th scope="col" className="max-sm:hidden">
              Email
            </th>
            <th scope="col">Currency</th>
            <th scope="col" className="text-right">
              Lead time
            </th>
            <th scope="col" className="text-right">
              Items
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {suppliers.map((supplier) => (
            <SupplierRow key={supplier.id} supplier={supplier} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SupplierRow({ supplier }: { supplier: SupplierSummary }) {
  const { id, name, email, currency, leadTimeDays, itemCount } = supplier;

  return (
    <tr className="align-top hover:bg-muted/50">
      <th scope="row" className={`${CELL} font-medium wrap-anywhere`}>
        <Link
          href={`/suppliers/${id}`}
          className="underline-offset-4 hover:underline"
        >
          {name}
        </Link>
        <span className="block text-xs font-normal text-muted-foreground sm:hidden">
          {email}
        </span>
      </th>
      <td className={`${CELL} wrap-anywhere max-sm:hidden`}>
        {email ?? <span className="text-muted-foreground">No email</span>}
      </td>
      <td className={CELL}>{currency}</td>
      <td className={`${CELL} ${NUMBER}`}>
        {leadTimeDays === null ? <NotSet /> : formatDays(leadTimeDays)}
      </td>
      <td className={`${CELL} ${NUMBER}`}>{formatCount(itemCount)}</td>
    </tr>
  );
}
