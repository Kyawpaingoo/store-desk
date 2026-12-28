"use client";

import { PencilIcon } from "lucide-react";
import { FormDialog } from "@/components/forms/form-dialog";
import { TextField } from "@/components/forms/form-field";
import { readWholeNumber } from "@/components/forms/input-errors";
import { Button } from "@/components/ui/button";
import {
  reorderSettingSchema,
  type ReorderSettingValues,
} from "@/modules/purchasing/reorder-setting";
import type { SupplierItemView } from "@/modules/purchasing/supplier";
import { variantName } from "./variant-text";

type ReorderSettingButtonProps = Pick<
  SupplierItemView,
  "variant" | "safetyStock" | "coverDays"
>;

export function ReorderSettingButton({
  variant,
  safetyStock,
  coverDays,
}: ReorderSettingButtonProps) {
  const name = variantName(variant);

  return (
    <FormDialog
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Edit safety stock and cover days of ${name}`}
        >
          <PencilIcon aria-hidden="true" />
        </Button>
      }
      title="Edit safety stock and cover days"
      description={`These belong to ${name} itself. They are the same with every supplier.`}
      request={{ url: `/api/reorder-settings/${variant.id}`, method: "PATCH" }}
      schema={reorderSettingSchema}
      readInput={(data): ReorderSettingValues => ({
        safetyStock: readWholeNumber(String(data.get("safetyStock"))) ?? NaN,
        coverDays: readWholeNumber(String(data.get("coverDays"))) ?? NaN,
      })}
      submitLabel="Save settings"
    >
      {(errors) => (
        <>
          <TextField
            label="Safety stock"
            name="safetyStock"
            inputMode="numeric"
            className="tabular-nums"
            hint="Extra units to keep, in case sales are higher or a delivery is late."
            defaultValue={safetyStock}
            error={errors.safetyStock}
          />
          <TextField
            label="Cover days"
            name="coverDays"
            inputMode="numeric"
            className="tabular-nums"
            hint="How many days of sales the stock should last after an order arrives."
            defaultValue={coverDays}
            error={errors.coverDays}
          />
        </>
      )}
    </FormDialog>
  );
}
