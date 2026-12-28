import { formatCount } from "@/components/format";
import { formatVariant } from "@/components/stock/stock-format";
import type { StockBatchLineView } from "@/modules/stock-batches/stock-batch";
import { ConflictChoice } from "./conflict-choice";

interface ConflictListProps {
  lines: StockBatchLineView[];
  isBusy: boolean;
  /** The quantity is null to keep the number that Shopify has. */
  onResolve: (lineId: string, quantity: number | null) => void;
}

export function ConflictList({ lines, isBusy, onResolve }: ConflictListProps) {
  return (
    <section aria-label="Conflicts" className="flex flex-col gap-2">
      <h2 className="font-medium">Choose which number is right</h2>
      <p className="max-w-xl text-muted-foreground">
        The number in Shopify changed after you saw it, so it was not
        overwritten.
      </p>
      <ul className="flex flex-col divide-y rounded-lg border">
        {lines.map((line) => (
          <li
            key={line.id}
            className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-3"
          >
            <div className="min-w-48">
              <h3 className="font-medium">{line.productTitle}</h3>
              <p className="text-muted-foreground">
                {[formatVariant(line), line.sku || "No SKU", line.locationName]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            <dl className="flex gap-6">
              <Quantity label="You saw" value={line.fromQuantity} />
              <Quantity label="You want" value={line.toQuantity} />
              <Quantity label="Shopify has" value={line.shopifyQuantity ?? 0} />
            </dl>
            <ConflictChoice
              line={line}
              isBusy={isBusy}
              onResolve={(quantity) => onResolve(line.id, quantity)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Quantity({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{formatCount(value)}</dd>
    </div>
  );
}
