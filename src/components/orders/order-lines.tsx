import { XIcon } from "lucide-react";
import { useId } from "react";
import { formatAmount, formatCount } from "@/components/format";
import { WhyButton } from "@/components/reorder/why-button";
import { variantName, variantTitle } from "@/components/suppliers/variant-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PurchaseOrderLineView } from "@/modules/purchasing/purchase-order";
import type { OrderAmounts } from "./order-draft";

const CELL = "px-3 py-2";
const NUMBER = "text-right tabular-nums whitespace-nowrap";

interface LineEditing {
  quantityText: (line: PurchaseOrderLineView) => string;
  errorOf: (line: PurchaseOrderLineView) => string | undefined;
  isSaving: boolean;
  onType: (lineId: string, text: string) => void;
  onRemove: (lineId: string) => void;
}

interface OrderLinesProps {
  lines: PurchaseOrderLineView[];
  /** Null while a typed value cannot be used. */
  amounts: OrderAmounts | null;
  /** Null for an order that cannot be changed. */
  editing: LineEditing | null;
}

export function OrderLines({ lines, amounts, editing }: OrderLinesProps) {
  return (
    // Without `relative`, the sr-only texts would widen the whole page on a phone.
    <div className="relative shrink-0 overflow-x-auto rounded-lg border">
      <table
        aria-label="Order lines"
        className="w-full border-separate border-spacing-0 text-left text-sm"
      >
        <thead className="bg-muted text-muted-foreground">
          <tr className="*:border-b *:px-3 *:py-2 *:font-medium *:whitespace-nowrap">
            <th scope="col" className="sticky left-0 z-10 bg-muted">
              Item
            </th>
            <th scope="col" className="text-right">
              Suggested
            </th>
            <th scope="col" className="text-right">
              Quantity
            </th>
            <th scope="col" className="text-right">
              Unit cost
            </th>
            <th scope="col" className="text-right">
              Line total
            </th>
            <th scope="col" className="text-right">
              Freight share
            </th>
            <th scope="col" className="text-right">
              Duty
            </th>
            {editing && (
              <th scope="col">
                <span className="sr-only">Remove</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>*]:border-b-0">
          {lines.map((line) => (
            <OrderLine
              key={line.id}
              line={line}
              amounts={amounts?.lines[line.id]}
              editing={editing}
              isOnlyLine={lines.length === 1}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface OrderLineProps {
  line: PurchaseOrderLineView;
  amounts: OrderAmounts["lines"][string] | undefined;
  editing: LineEditing | null;
  isOnlyLine: boolean;
}

function OrderLine({ line, amounts, editing, isOnlyLine }: OrderLineProps) {
  const { variant, suggestion } = line;

  return (
    <tr className="*:border-b *:align-top">
      <th
        scope="row"
        className={`${CELL} sticky left-0 z-10 min-w-36 bg-background text-left font-normal max-sm:max-w-36`}
      >
        <span className="font-medium wrap-anywhere">
          {variant.sku || "No SKU"}
        </span>
        <span className="block text-muted-foreground">
          {variantTitle(variant)}
        </span>
      </th>
      <td className={`${CELL} ${NUMBER}`}>
        {formatCount(suggestion.suggested)}{" "}
        <WhyButton
          variant={variant}
          calculation={suggestion}
          source="The values from when this order was created."
        />
      </td>
      <td className={`${CELL} ${NUMBER} ${editing ? "py-1" : ""}`}>
        {editing ? (
          <QuantityInput line={line} editing={editing} />
        ) : (
          formatCount(line.quantity)
        )}
      </td>
      <td className={`${CELL} ${NUMBER}`}>{formatAmount(line.unitCost)}</td>
      <td className={`${CELL} ${NUMBER}`}>
        <Amount value={amounts?.lineTotal} />
      </td>
      <td className={`${CELL} ${NUMBER}`}>
        <Amount value={amounts?.freightShare} />
      </td>
      <td className={`${CELL} ${NUMBER}`}>
        <Amount value={amounts?.duty} />
      </td>
      {editing && (
        <td className="px-1 py-1">
          {!isOnlyLine && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${variantName(variant)}`}
              onClick={() => editing.onRemove(line.id)}
            >
              <XIcon aria-hidden="true" />
            </Button>
          )}
        </td>
      )}
    </tr>
  );
}

function QuantityInput({
  line,
  editing,
}: {
  line: PurchaseOrderLineView;
  editing: LineEditing;
}) {
  const id = useId();
  const error = editing.errorOf(line);

  return (
    <>
      <Input
        inputMode="numeric"
        autoComplete="off"
        aria-label={`Quantity of ${variantName(line.variant)}`}
        aria-invalid={error !== undefined}
        aria-describedby={`${id}-error`}
        readOnly={editing.isSaving}
        className="ml-auto w-24 text-right tabular-nums"
        value={editing.quantityText(line)}
        onChange={(event) => editing.onType(line.id, event.target.value)}
      />
      <p
        id={`${id}-error`}
        className="ml-auto max-w-36 text-xs whitespace-normal text-destructive empty:hidden"
      >
        {error}
      </p>
    </>
  );
}

export function Amount({ value }: { value: string | undefined }) {
  if (value !== undefined) return formatAmount(value);
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">–</span>
      <span className="sr-only">Not known until every value is correct</span>
    </span>
  );
}
