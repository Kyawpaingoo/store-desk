import { z } from "zod";
import { Currency } from "@/db/generated/enums";
import { MAX_REORDER_DAYS, MAX_REORDER_SETTING } from "@/modules/reorder";
import { moneySchema, wholeNumberSchema } from "./fields";

export type { Currency };

export const CURRENCIES = Object.values(Currency);
export const SUPPLIER_NAME_MAX_LENGTH = 100;
export const VARIANT_SEARCH_MAX_LENGTH = 100;

// PostgreSQL text cannot hold this character.
const withoutNull = (value: string) => !value.includes("\0");
const INVALID_CHARACTER = "Remove the invalid character.";

export const newSupplierSchema = z.strictObject({
  name: z
    .string("Enter a name.")
    .trim()
    .min(1, "Enter a name.")
    .max(
      SUPPLIER_NAME_MAX_LENGTH,
      `Use ${SUPPLIER_NAME_MAX_LENGTH} characters or fewer.`,
    )
    .refine(withoutNull, INVALID_CHARACTER),
  email: z
    .string()
    .trim()
    .transform((email) => email || null)
    .pipe(z.email("Enter a valid email address.").max(254).nullable())
    .nullable(),
  currency: z.enum(CURRENCIES, "Choose a currency."),
  /** Null while it is not known. The reorder page then shows "Setup needed". */
  leadTimeDays: wholeNumberSchema(0, MAX_REORDER_DAYS).nullable(),
});

export const supplierChangeSchema = newSupplierSchema.extend({
  id: z.uuid("This is not a supplier ID."),
});

export const supplierItemChangeSchema = z.strictObject({
  /** Decimal text such as "4.35", in the supplier's currency. */
  unitCost: moneySchema,
  cartonSize: wholeNumberSchema(1, MAX_REORDER_SETTING).nullable(),
  minimumOrder: wholeNumberSchema(0, MAX_REORDER_SETTING),
  /** True takes the place of the variant's preferred supplier. */
  preferred: z.boolean(),
});

export const newSupplierItemSchema = supplierItemChangeSchema.extend({
  variantId: z.uuid("Choose a variant."),
});

export const variantSearchSchema = z.object({
  search: z
    .string()
    .trim()
    .max(
      VARIANT_SEARCH_MAX_LENGTH,
      `Search for ${VARIANT_SEARCH_MAX_LENGTH} characters or fewer.`,
    )
    .refine(withoutNull, INVALID_CHARACTER)
    .default(""),
});

export type NewSupplier = z.output<typeof newSupplierSchema>;
export type SupplierChange = z.output<typeof supplierChangeSchema>;
export type NewSupplierItem = z.output<typeof newSupplierItemSchema>;
export type SupplierItemChange = z.output<typeof supplierItemChangeSchema>;

/** What the browser sends. */
export type NewSupplierItemBody = z.input<typeof newSupplierItemSchema>;
export type SupplierItemChangeBody = z.input<typeof supplierItemChangeSchema>;

export interface SupplierSummary {
  id: string;
  name: string;
  email: string | null;
  currency: Currency;
  leadTimeDays: number | null;
  itemCount: number;
}

export interface VariantLabel {
  id: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
}

export interface SupplierItemView {
  id: string;
  variant: VariantLabel;
  /** Decimal text in the supplier's currency. */
  unitCost: string;
  cartonSize: number | null;
  minimumOrder: number;
  preferred: boolean;
  /** The values in use, with the defaults for a variant without its own. */
  safetyStock: number;
  coverDays: number;
}

export interface SupplierDetails extends SupplierSummary {
  items: SupplierItemView[];
}

/** The answer of GET /api/variants. */
export interface VariantSearchAnswer {
  variants: VariantLabel[];
}
