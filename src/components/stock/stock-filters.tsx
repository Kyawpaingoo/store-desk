"use client";

import { useId, useRef, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { useDraft } from "@/hooks/use-draft";
import {
  stockQuerySchema,
  type StockLocation,
} from "@/modules/stock/stock-query";
import type { StockView } from "./stock-view";

const { search: searchSchema, maxQuantity: maxQuantitySchema } =
  stockQuerySchema.shape;

export type StockFilterChange = Partial<
  Pick<StockView, "search" | "maxQuantity">
>;

interface StockFiltersProps {
  view: StockView;
  locations: StockLocation[];
  editedOnly: boolean;
  onLocationChange: (location: string) => void;
  onFilterChange: (change: StockFilterChange) => void;
  onEditedOnlyChange: (editedOnly: boolean) => void;
}

function parseQuantity(text: string) {
  return maxQuantitySchema.safeParse(text.trim() || undefined);
}

export function StockFilters({
  view,
  locations,
  editedOnly,
  onLocationChange,
  onFilterChange,
  onEditedOnlyChange,
}: StockFiltersProps) {
  const id = useId();
  const searchRef = useRef<HTMLInputElement>(null);

  const search = useDraft(view.search, (text) => {
    const result = searchSchema.safeParse(text);
    if (result.success) onFilterChange({ search: result.data });
  });
  const quantity = useDraft(String(view.maxQuantity ?? ""), (text) => {
    const result = parseQuantity(text);
    if (result.success) onFilterChange({ maxQuantity: result.data });
  });

  const searchError = searchSchema.safeParse(search.text).error?.issues[0];
  const quantityError = parseQuantity(quantity.text).error?.issues[0];
  const isKnownLocation = locations.some(({ id }) => id === view.location);

  function clearFilters() {
    search.reset();
    quantity.reset();
    onFilterChange({ search: "", maxQuantity: undefined });
    searchRef.current?.focus();
  }

  return (
    <div role="search" className="flex flex-wrap items-start gap-x-4 gap-y-3 max-sm:grid max-sm:grid-cols-[1fr_auto]">
      <div className="flex flex-col gap-1.5 max-sm:col-span-2">
        <Label htmlFor={`${id}-location`}>Location</Label>
        <NativeSelect
          id={`${id}-location`}
          className="w-48 max-sm:w-full"
          value={isKnownLocation ? view.location : ""}
          onChange={(event) => onLocationChange(event.target.value)}
        >
          {!isKnownLocation && (
            <NativeSelectOption value="" disabled>
              Choose a location
            </NativeSelectOption>
          )}
          {locations.map((location) => (
            <NativeSelectOption key={location.id} value={location.id}>
              {location.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5 max-sm:col-span-2">
        <Label htmlFor={`${id}-search`}>Search</Label>
        <Input
          ref={searchRef}
          id={`${id}-search`}
          type="search"
          className="w-64 max-sm:w-full"
          placeholder="SKU or product"
          autoComplete="off"
          value={search.text}
          onChange={(event) => search.change(event.target.value)}
          onKeyDown={onEnter(search.sendNow)}
          aria-invalid={searchError !== undefined}
          aria-describedby={`${id}-search-error`}
        />
        <FieldError id={`${id}-search-error`} message={searchError?.message} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-quantity`}>Available at or below</Label>
        <Input
          id={`${id}-quantity`}
          inputMode="numeric"
          className="w-40 tabular-nums max-sm:w-full"
          placeholder="Any quantity"
          autoComplete="off"
          value={quantity.text}
          onChange={(event) => quantity.change(event.target.value)}
          onKeyDown={onEnter(quantity.sendNow)}
          aria-invalid={quantityError !== undefined}
          aria-describedby={`${id}-quantity-error`}
        />
        <FieldError
          id={`${id}-quantity-error`}
          message={quantityError?.message}
        />
      </div>
      <div className="mt-5 flex h-8 items-center gap-2">
        <Checkbox
          id={`${id}-edited`}
          checked={editedOnly}
          onCheckedChange={(checked) => onEditedOnlyChange(checked === true)}
        />
        <Label htmlFor={`${id}-edited`}>Edited rows only</Label>
      </div>
      {(search.text !== "" || quantity.text !== "") && (
        <Button variant="ghost" className="mt-5 max-sm:col-span-2 max-sm:mt-0 max-sm:justify-self-start" onClick={clearFilters}>
          Clear filters
        </Button>
      )}
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} aria-live="polite" className="text-xs text-destructive">
      {message}
    </p>
  );
}

function onEnter(send: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key === "Enter") send();
  };
}
