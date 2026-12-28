"use client";

import { PencilIcon } from "lucide-react";
import { useId } from "react";
import { FormDialog } from "@/components/forms/form-dialog";
import { TextField } from "@/components/forms/form-field";
import {
  readWholeNumber,
  type FieldErrors,
} from "@/components/forms/input-errors";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  newSupplierItemSchema,
  supplierItemChangeSchema,
  type NewSupplierItemBody,
  type SupplierDetails,
  type SupplierItemChangeBody,
  type SupplierItemView,
} from "@/modules/purchasing/supplier";
import { VariantPicker } from "./variant-picker";
import { variantName, variantTitle } from "./variant-text";

export function AddItemButton({
  supplier,
}: {
  supplier: Pick<SupplierDetails, "id" | "name" | "currency"> & {
    variantIds: string[];
  };
}) {
  return (
    <FormDialog
      trigger={<Button>Add item</Button>}
      title="Add item"
      description={`Something that ${supplier.name} sells to you.`}
      request={{ url: `/api/suppliers/${supplier.id}/items`, method: "POST" }}
      schema={newSupplierItemSchema}
      readInput={(data): NewSupplierItemBody => ({
        variantId: String(data.get("variantId")),
        ...readItem(data),
      })}
      submitLabel="Add item"
    >
      {(errors) => (
        <>
          <VariantPicker
            name="variantId"
            addedVariantIds={supplier.variantIds}
            error={errors.variantId}
          />
          <ItemFields currency={supplier.currency} errors={errors} />
        </>
      )}
    </FormDialog>
  );
}

interface EditItemButtonProps {
  item: SupplierItemView;
  currency: string;
}

export function EditItemButton({ item, currency }: EditItemButtonProps) {
  return (
    <FormDialog
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Edit ${variantName(item.variant)}`}
        >
          <PencilIcon aria-hidden="true" />
        </Button>
      }
      title={`Edit ${variantName(item.variant)}`}
      description={variantTitle(item.variant)}
      request={{ url: `/api/supplier-items/${item.id}`, method: "PATCH" }}
      schema={supplierItemChangeSchema}
      readInput={readItem}
      submitLabel="Save item"
    >
      {(errors) => (
        <ItemFields currency={currency} errors={errors} item={item} />
      )}
    </FormDialog>
  );
}

function readItem(data: FormData): SupplierItemChangeBody {
  return {
    unitCost: String(data.get("unitCost")),
    cartonSize: readWholeNumber(String(data.get("cartonSize"))),
    minimumOrder: readWholeNumber(String(data.get("minimumOrder"))) ?? NaN,
    preferred: data.has("preferred"),
  };
}

interface ItemFieldsProps {
  currency: string;
  errors: FieldErrors;
  item?: SupplierItemView;
}

function ItemFields({ currency, errors, item }: ItemFieldsProps) {
  const id = useId();

  return (
    <>
      <TextField
        label={`Unit cost in ${currency}`}
        name="unitCost"
        inputMode="decimal"
        className="tabular-nums"
        defaultValue={item?.unitCost}
        error={errors.unitCost}
      />
      <TextField
        label="Carton size (optional)"
        name="cartonSize"
        inputMode="numeric"
        className="tabular-nums"
        hint="Units in one carton. The reorder page needs it, because it suggests full cartons."
        defaultValue={item?.cartonSize ?? ""}
        error={errors.cartonSize}
      />
      <TextField
        label="Minimum order"
        name="minimumOrder"
        inputMode="numeric"
        className="tabular-nums"
        hint="The fewest units this supplier accepts. 0 means no minimum."
        defaultValue={item?.minimumOrder ?? 0}
        error={errors.minimumOrder}
      />
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            name="preferred"
            aria-describedby={`${id}-hint`}
            defaultChecked={item?.preferred ?? false}
          />
          <Label htmlFor={id}>Preferred supplier for this item</Label>
        </div>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          The reorder page orders from the preferred supplier. An item has only
          one, so this replaces another supplier that was preferred.
        </p>
      </div>
    </>
  );
}
