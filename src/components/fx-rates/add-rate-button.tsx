"use client";

import { FormDialog } from "@/components/forms/form-dialog";
import { FormField, TextField } from "@/components/forms/form-field";
import type { FieldErrors } from "@/components/forms/input-errors";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { useTimeZone } from "@/hooks/use-time-zone";
import { newFxRateSchema } from "@/modules/purchasing/fx-rate";
import { CURRENCIES } from "@/modules/purchasing/supplier";
import { readLocalTime } from "./fx-rate-text";

export function AddRateButton() {
  return (
    <FormDialog
      trigger={<Button>Add rate</Button>}
      title="Add exchange rate"
      description="Check it before you add it. A rate cannot be changed or removed. To correct one, add a new rate."
      request={{ url: "/api/fx-rates", method: "POST" }}
      schema={newFxRateSchema}
      readInput={(data) => ({
        fromCurrency: String(data.get("fromCurrency")),
        toCurrency: String(data.get("toCurrency")),
        rate: String(data.get("rate")),
        effectiveAt: readLocalTime(String(data.get("effectiveAt"))),
      })}
      submitLabel="Add rate"
    >
      {(errors) => <RateFields errors={errors} />}
    </FormDialog>
  );
}

function RateFields({ errors }: { errors: FieldErrors }) {
  const timeZone = useTimeZone();

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <CurrencyField
          label="From"
          name="fromCurrency"
          error={errors.fromCurrency}
        />
        <CurrencyField label="To" name="toCurrency" error={errors.toCurrency} />
      </div>
      <TextField
        label="Rate"
        name="rate"
        inputMode="decimal"
        className="tabular-nums"
        hint="How much of the second currency you get for 1 of the first, for example 35.1234."
        error={errors.rate}
      />
      <TextField
        label="Starts (optional)"
        name="effectiveAt"
        type="datetime-local"
        className="tabular-nums"
        hint={`In your time zone, ${timeZone}. Leave it empty to start now.`}
        error={errors.effectiveAt}
      />
    </>
  );
}

interface CurrencyFieldProps {
  label: string;
  name: string;
  error?: string;
}

function CurrencyField({ label, name, error }: CurrencyFieldProps) {
  return (
    <FormField label={label} error={error}>
      {(field) => (
        <NativeSelect {...field} name={name} className="w-full" defaultValue="">
          <NativeSelectOption value="">Choose</NativeSelectOption>
          {CURRENCIES.map((currency) => (
            <NativeSelectOption key={currency} value={currency}>
              {currency}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
    </FormField>
  );
}
