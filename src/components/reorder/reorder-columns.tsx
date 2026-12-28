import {
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  createColumnHelper,
  metaHelper,
  rowSortingFeature,
  tableFeatures,
  type Row,
} from "@tanstack/react-table";
import Link from "next/link";
import { formatAmount, formatCount } from "@/components/format";
import { Badge } from "@/components/ui/badge";
import type { MissingSetup } from "@/modules/reorder";
import {
  needsSetup,
  suggestionText,
  type ReorderListRow,
  type ReorderSort,
} from "./reorder-list";

export const reorderFeatures = tableFeatures({
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  rowSortingFeature,
  columnMeta: metaHelper<{ title: string; numeric?: boolean }>(),
});

export type ReorderTableRow = Row<typeof reorderFeatures, ReorderListRow>;

const helper = createColumnHelper<typeof reorderFeatures, ReorderListRow>();

const LIMITS = { minSize: 80, maxSize: 500 };

type NumberColumn = Exclude<
  ReorderSort,
  "sku" | "product" | "supplier" | "suggested"
>;

function numberColumn(id: NumberColumn, title: string, size = 130) {
  return helper.accessor((row) => row[id], {
    ...LIMITS,
    id,
    size,
    header: title,
    meta: { title, numeric: true },
    cell: ({ getValue }) => {
      const value = getValue();
      return value === null ? <Unknown /> : formatCount(value);
    },
  });
}

// The IDs are the names that a ReorderView sorts by. The grid itself fills "sku" and "quantity".
export const reorderColumns = helper.columns([
  helper.accessor("sku", {
    ...LIMITS,
    size: 230,
    header: "SKU",
    meta: { title: "SKU" },
  }),
  helper.accessor("product", {
    ...LIMITS,
    size: 260,
    header: "Product",
    meta: { title: "Product" },
  }),
  helper.accessor("suggested", {
    ...LIMITS,
    size: 170,
    header: "Suggested",
    meta: { title: "Suggested", numeric: true },
    cell: ({ row }) =>
      needsSetup(row.original) ? (
        <span className="text-muted-foreground">Setup needed</span>
      ) : (
        suggestionText(row.original)
      ),
  }),
  helper.display({
    ...LIMITS,
    id: "quantity",
    size: 130,
    header: "Quantity",
    enableSorting: false,
    meta: { title: "Quantity", numeric: true },
  }),
  helper.accessor("supplier", {
    ...LIMITS,
    size: 280,
    header: "Preferred supplier",
    meta: { title: "Preferred supplier" },
    cell: ({ row }) => <SupplierCell entry={row.original} />,
  }),
  numberColumn("sold", "Sold in 28 days", 160),
  numberColumn("available", "Available", 120),
  numberColumn("onOrder", "On order", 120),
  numberColumn("position", "Stock position", 150),
  numberColumn("reorderPoint", "Reorder point", 145),
  numberColumn("targetStock", "Target stock", 140),
  numberColumn("safetyStock", "Safety stock", 140),
  numberColumn("leadTime", "Lead time (days)", 165),
  numberColumn("coverDays", "Cover days", 130),
  numberColumn("cartonSize", "Carton size", 130),
  numberColumn("minimumOrder", "Minimum order", 155),
  helper.accessor(({ row }) => row.unitCost, {
    ...LIMITS,
    id: "unitCost",
    size: 140,
    header: "Unit cost",
    enableSorting: false,
    meta: { title: "Unit cost", numeric: true },
    cell: ({ getValue, row }) => {
      const cost = getValue();
      const { supplier } = row.original.row;
      return cost && supplier ? (
        `${supplier.currency} ${formatAmount(cost)}`
      ) : (
        <Unknown />
      );
    },
  }),
]);

const MISSING_TEXT: Record<MissingSetup, string> = {
  supplier: "preferred supplier",
  lead_time: "lead time",
  carton_size: "carton size",
};

function SupplierCell({ entry }: { entry: ReorderListRow }) {
  const { supplier, calculation } = entry.row;
  if (calculation.status !== "setup_needed") return supplier?.name;

  // Lead time and carton size belong to the supplier, so without one they say nothing new.
  const missing = supplier
    ? calculation.missing.map((part) => MISSING_TEXT[part]).join(" or ")
    : MISSING_TEXT.supplier;
  return (
    <Badge asChild variant="outline" className="border-dashed">
      <Link
        href={supplier ? `/suppliers/${supplier.id}` : "/suppliers"}
        className="underline-offset-4 hover:underline"
      >
        No {missing}
        {supplier && `: ${supplier.name}`}
      </Link>
    </Badge>
  );
}

function Unknown() {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">–</span>
      <span className="sr-only">Not known</span>
    </span>
  );
}
