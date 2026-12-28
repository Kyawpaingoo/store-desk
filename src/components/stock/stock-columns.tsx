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
import { formatDateTime } from "@/components/format";
import { useTimeZone } from "@/hooks/use-time-zone";
import { COLUMN_WIDTHS, type StockColumnId } from "./column-widths";
import { formatAvailable, formatVariant, stockStatus } from "./stock-format";
import type { ListedRow } from "./stock-row";
import { StockStatusBadge } from "./stock-status-badge";

interface StockColumnMeta {
  title: string;
  numeric?: boolean;
}

export const stockFeatures = tableFeatures({
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  rowSortingFeature,
  columnMeta: metaHelper<StockColumnMeta>(),
});

export type StockTableRow = Row<typeof stockFeatures, ListedRow>;

const helper = createColumnHelper<typeof stockFeatures, ListedRow>();

function settings(id: StockColumnId, meta: StockColumnMeta) {
  return { id, header: meta.title, meta, ...COLUMN_WIDTHS[id] };
}

export const stockColumns = helper.columns([
  helper.accessor("sku", {
    ...settings("sku", { title: "SKU" }),
    cell: ({ getValue }) =>
      getValue() || <span className="text-muted-foreground">No SKU</span>,
  }),
  helper.accessor("productTitle", settings("product", { title: "Product" })),
  helper.accessor(formatVariant, {
    ...settings("variant", { title: "Variant" }),
    cell: ({ getValue }) => getValue() ?? <NoValue label="No options" />,
  }),
  helper.accessor(formatAvailable, {
    ...settings("available", { title: "Available", numeric: true }),
    cell: ({ getValue }) => getValue() ?? <NoValue label="No quantity" />,
  }),
  helper.accessor("lastSyncedAt", {
    ...settings("lastSynced", { title: "Last synced" }),
    cell: ({ getValue }) => <LastSynced iso={getValue()} />,
  }),
  helper.accessor((row) => stockStatus(row), {
    ...settings("status", { title: "Status" }),
    enableSorting: false,
    enableResizing: false,
    cell: ({ getValue }) => <StockStatusBadge status={getValue()} />,
  }),
]);

function LastSynced({ iso }: { iso: string | null }) {
  const timeZone = useTimeZone();
  if (iso === null) return <NoValue label="Never" />;

  return (
    <time dateTime={iso}>{timeZone && formatDateTime(iso, timeZone)}</time>
  );
}

function NoValue({ label }: { label: string }) {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
