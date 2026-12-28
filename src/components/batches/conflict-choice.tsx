import { useId, useState, type SubmitEvent } from "react";
import { formatCount } from "@/components/format";
import { parseQuantity, QUANTITY_ERROR } from "@/components/stock/quantity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StockBatchLineView } from "@/modules/stock-batches/stock-batch";

interface ConflictChoiceProps {
  line: StockBatchLineView;
  isBusy: boolean;
  onResolve: (quantity: number | null) => void;
}

export function ConflictChoice({
  line,
  isBusy,
  onResolve,
}: ConflictChoiceProps) {
  const id = useId();
  const [text, setText] = useState("");
  const [hasError, setHasError] = useState(false);
  const { toQuantity, shopifyQuantity } = line;
  const name = `${line.sku || line.productTitle} at ${line.locationName}`;

  function submitOther(event: SubmitEvent) {
    event.preventDefault();
    const quantity = parseQuantity(text);
    if (quantity === null) setHasError(true);
    else onResolve(quantity);
  }

  return (
    <div
      role="group"
      aria-label={`Number for ${name}`}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          aria-disabled={isBusy}
          onClick={() => onResolve(null)}
        >
          Keep Shopify’s {formatCount(shopifyQuantity ?? 0)}
        </Button>
        {toQuantity !== shopifyQuantity && (
          <Button
            variant="outline"
            aria-disabled={isBusy}
            onClick={() => onResolve(toQuantity)}
          >
            Use my {formatCount(toQuantity)}
          </Button>
        )}
      </div>
      <form className="flex gap-2" noValidate onSubmit={submitOther}>
        <Input
          aria-label={`Another number for ${name}`}
          aria-invalid={hasError}
          aria-describedby={hasError ? `${id}-error` : undefined}
          placeholder="Another number"
          inputMode="numeric"
          autoComplete="off"
          className="w-36"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setHasError(false);
          }}
        />
        <Button type="submit" variant="outline" aria-disabled={isBusy}>
          Use this
        </Button>
      </form>
      {hasError && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {QUANTITY_ERROR}
        </p>
      )}
    </div>
  );
}
