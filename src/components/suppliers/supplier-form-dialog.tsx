"use client";

import { useRouter } from "next/navigation";
import { FormDialog } from "@/components/forms/form-dialog";
import { FormField, TextField } from "@/components/forms/form-field";
import {
  readWholeNumber,
  type FieldErrors,
} from "@/components/forms/input-errors";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  CURRENCIES,
  newSupplierSchema,
  SUPPLIER_NAME_MAX_LENGTH,
  supplierChangeSchema,
  type SupplierSummary,
} from "@/modules/purchasing/supplier";

const SUPPLIERS_URL = "/api/suppliers";

export function AddSupplierButton() {
  const router = useRouter();

  return (
    <FormDialog<{ id: string }>
      trigger={<Button>Add supplier</Button>}
      title="Add supplier"
      description="You can add the items it sells in the next step."
      request={{ url: SUPPLIERS_URL, method: "POST" }}
      schema={newSupplierSchema}
      readInput={readSupplier}
      submitLabel="Add supplier"
      onSaved={({ id }) => router.push(`/suppliers/${id}`)}
    >
      {(errors) => <SupplierFields errors={errors} />}
    </FormDialog>
  );
}

export function EditSupplierButton({
  supplier,
}: {
  supplier: SupplierSummary;
}) {
  return (
    <FormDialog
      trigger={<Button variant="outline">Edit supplier</Button>}
      title="Edit supplier"
      description={`Change the details of ${supplier.name}.`}
      request={{ url: SUPPLIERS_URL, method: "PATCH" }}
      schema={supplierChangeSchema}
      readInput={(data) => ({ id: supplier.id, ...readSupplier(data) })}
      submitLabel="Save supplier"
    >
      {(errors) => <SupplierFields errors={errors} supplier={supplier} />}
    </FormDialog>
  );
}

function readSupplier(data: FormData) {
  return {
    name: String(data.get("name")),
    email: String(data.get("email")),
    currency: String(data.get("currency")),
    leadTimeDays: readWholeNumber(String(data.get("leadTimeDays"))),
  };
}

interface SupplierFieldsProps {
  errors: FieldErrors;
  supplier?: SupplierSummary;
}

function SupplierFields({ errors, supplier }: SupplierFieldsProps) {
  const isCurrencyLocked = supplier !== undefined && supplier.itemCount > 0;

  return (
    <>
      <TextField
        label="Name"
        name="name"
        maxLength={SUPPLIER_NAME_MAX_LENGTH}
        defaultValue={supplier?.name}
        error={errors.name}
      />
      <TextField
        label="Email (optional)"
        name="email"
        inputMode="email"
        defaultValue={supplier?.email ?? ""}
        error={errors.email}
      />
      <FormField
        label="Currency"
        hint={
          isCurrencyLocked
            ? "The unit costs of its items are in this currency, so it cannot change while the supplier has items."
            : "All unit costs and orders of this supplier use it."
        }
        error={errors.currency}
      >
        {(field) => (
          <NativeSelect
            {...field}
            name="currency"
            className="w-full"
            defaultValue={supplier?.currency ?? ""}
          >
            {!supplier && (
              <NativeSelectOption value="">
                Choose a currency
              </NativeSelectOption>
            )}
            {CURRENCIES.map((currency) => (
              <NativeSelectOption
                key={currency}
                value={currency}
                disabled={isCurrencyLocked && currency !== supplier.currency}
              >
                {currency}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <TextField
        label="Lead time in days (optional)"
        name="leadTimeDays"
        inputMode="numeric"
        className="tabular-nums"
        hint="From sending an order to receiving it. The reorder page needs it."
        defaultValue={supplier?.leadTimeDays ?? ""}
        error={errors.leadTimeDays}
      />
    </>
  );
}
