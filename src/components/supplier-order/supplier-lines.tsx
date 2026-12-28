import type { ReactNode } from "react";
import { formatAmount, formatCount } from "@/components/format";
import { variantTitle } from "@/components/suppliers/variant-text";
import type { SupplierOrderView } from "@/modules/purchasing/supplier-order";

const CELL = "px-3 py-2 max-sm:px-2";
const NUMBER = `${CELL} text-right whitespace-nowrap tabular-nums`;

export function SupplierLines({ order }: { order: SupplierOrderView }) {
  const { currency, lines, subtotal, freight, duty, total } = order;

  return (
    <>
      <div className="overflow-x-auto rounded-lg border">
        <table aria-label="Items" className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-muted-foreground">
            <tr className="*:px-3 *:py-2 *:font-medium max-sm:*:px-2">
              <th scope="col">Item</th>
              <th scope="col" className="text-right">
                Quantity
              </th>
              <th scope="col" className="text-right max-sm:hidden">
                Unit cost
              </th>
              <th scope="col" className="text-right">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lines.map(({ id, variant, quantity, unitCost, lineTotal }) => (
              <tr key={id} className="align-top">
                <th scope="row" className={`${CELL} font-normal`}>
                  <span className="block font-medium wrap-anywhere">
                    {variant.sku || "No SKU"}
                  </span>
                  <span className="block text-muted-foreground">
                    {variantTitle({ id, ...variant })}
                  </span>
                  <span className="block text-muted-foreground tabular-nums sm:hidden">
                    {currency} {formatAmount(unitCost)} each
                  </span>
                </th>
                <td className={NUMBER}>{formatCount(quantity)}</td>
                <td className={`${NUMBER} max-sm:hidden`}>
                  {formatAmount(unitCost)}
                </td>
                <td className={NUMBER}>{formatAmount(lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl
        aria-label="Order total"
        className="flex w-full max-w-sm flex-col gap-1.5 self-end rounded-lg border p-3 text-sm tabular-nums"
      >
        <TotalRow label="Items">{formatAmount(subtotal)}</TotalRow>
        <TotalRow label="Freight">{formatAmount(freight)}</TotalRow>
        <TotalRow label="Duty">{formatAmount(duty)}</TotalRow>
        <div className="flex justify-between gap-4 border-t pt-1.5 font-semibold">
          <dt>Total</dt>
          <dd>
            {currency} {formatAmount(total)}
          </dd>
        </div>
      </dl>
    </>
  );
}

function TotalRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
