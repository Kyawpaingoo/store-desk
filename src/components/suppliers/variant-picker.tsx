"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { TextField } from "@/components/forms/form-field";
import { canRetry, RequestError, requestJson } from "@/components/request";
import { Button } from "@/components/ui/button";
import { useDraft } from "@/hooks/use-draft";
import {
  VARIANT_SEARCH_MAX_LENGTH,
  type VariantLabel,
  type VariantSearchAnswer,
} from "@/modules/purchasing/supplier";
import { variantName, variantTitle } from "./variant-text";

// The most that GET /api/variants returns.
const MAX_RESULTS = 20;

interface VariantPickerProps {
  /** The form field that holds the ID of the chosen variant. */
  name: string;
  addedVariantIds: string[];
  error?: string;
}

export function VariantPicker({
  name,
  addedVariantIds,
  error,
}: VariantPickerProps) {
  const id = useId();
  const [chosen, setChosen] = useState<VariantLabel | null>(null);
  const [search, setSearch] = useState("");
  const draft = useDraft(search, (text) => setSearch(text.trim()));

  const results = useQuery({
    queryKey: ["variants", search],
    queryFn: ({ signal }) =>
      requestJson<VariantSearchAnswer>(
        `/api/variants?${new URLSearchParams({ search })}`,
        { signal },
      ),
    placeholderData: keepPreviousData,
    networkMode: "always",
    retry: (failures, failure) => failures < 2 && canRetry(failure),
  });
  const variants = results.data?.variants;

  function statusText() {
    if (results.isPending) return "Loading products...";
    if (!variants) return "";
    if (results.isPlaceholderData) return "Searching...";
    if (variants.length === 0) return "No product or SKU matches this search.";
    return variants.length < MAX_RESULTS
      ? ""
      : `The first ${MAX_RESULTS} matches. Type more to find others.`;
  }

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name={name} value={chosen?.id ?? ""} />
      <TextField
        label="Item"
        type="search"
        placeholder="Search for a SKU or product"
        maxLength={VARIANT_SEARCH_MAX_LENGTH}
        value={draft.text}
        onChange={(event) => draft.change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          // Otherwise Enter would submit the form.
          event.preventDefault();
          draft.sendNow();
        }}
        hint={chosen && `Chosen: ${variantName(chosen)}`}
        error={error}
      />
      {results.error && !variants && (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p>{errorText(results.error)}</p>
          <Button variant="outline" onClick={() => void results.refetch()}>
            Try again
          </Button>
        </div>
      )}
      <p role="status" className="text-xs text-muted-foreground empty:hidden">
        {statusText()}
      </p>
      {variants && variants.length > 0 && (
        <fieldset className="max-h-44 overflow-y-auto rounded-lg border">
          <legend className="sr-only">Matching items</legend>
          {variants.map((variant) => {
            const isAdded = addedVariantIds.includes(variant.id);
            return (
              <label
                key={variant.id}
                className="flex items-start gap-2 border-b px-2.5 py-1.5 last:border-b-0 hover:bg-muted/50 has-checked:bg-muted has-disabled:opacity-60"
              >
                <input
                  type="radio"
                  name={`${id}-variant`}
                  className="mt-0.5 accent-primary"
                  checked={chosen?.id === variant.id}
                  disabled={isAdded}
                  onChange={() => setChosen(variant)}
                />
                <span className="min-w-0">
                  <span className="font-medium wrap-anywhere">
                    {variant.sku || "No SKU"}
                  </span>
                  {isAdded && " (already added)"}
                  <span className="block text-muted-foreground">
                    {variantTitle(variant)}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
    </div>
  );
}

function errorText(error: Error) {
  return error instanceof RequestError && error.status === 401
    ? "Your session has ended. Sign in again in a new tab, then try again."
    : "Could not load the products. Check your connection, then try again.";
}
