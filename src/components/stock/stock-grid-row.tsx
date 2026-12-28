import { FlexRender } from "@tanstack/react-table";
import { memo, type ReactNode } from "react";
import { formatCount } from "@/components/format";
import { cn } from "@/lib/utils";
import { EditedQuantity } from "./edited-quantity";
import type { StockTableRow } from "./stock-columns";
import type { StockEdit } from "./stock-edits";
import { stockStatus } from "./stock-format";
import { readOnlyReason } from "./stock-row";
import { StockStatusBadge } from "./stock-status-badge";

export const ROW_HEIGHT = 36;

interface GridRowProps {
  row: StockTableRow;
  index: number;
  /** Its place in the whole list, counted from 0. */
  listIndex: number;
  activeColumn: number | null;
  edit: StockEdit | undefined;
  /** Replaces the quantity while the user edits it. */
  editor: ReactNode;
  /** The start of the IDs of the texts that say why a cell cannot be edited. */
  reasonId: string;
}

export const GridRow = memo(function GridRow({
  row,
  index,
  listIndex,
  activeColumn,
  edit,
  editor,
  reasonId,
}: GridRowProps) {
  const { original } = row;
  const reason = readOnlyReason(edit?.row ?? original);

  return (
    <tr data-index={index} aria-rowindex={listIndex + 2} className="group">
      {row.getAllCells().map((cell, column) => {
        const frozen = cell.column.getIsPinned() !== false;
        const isQuantity = cell.column.id === "available";
        const isEditable = isQuantity && reason === null;
        const Cell = frozen ? "th" : "td";
        return (
          <Cell
            key={cell.id}
            scope={frozen ? "row" : undefined}
            tabIndex={column === activeColumn ? 0 : -1}
            aria-readonly={!isEditable}
            aria-describedby={
              isQuantity && reason ? `${reasonId}-${reason}` : undefined
            }
            style={{ height: ROW_HEIGHT }}
            className={cn(
              "truncate border-b bg-background px-3 py-0 text-left font-normal tabular-nums outline-foreground group-hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2",
              cell.column.columnDef.meta?.numeric && "text-right",
              frozen &&
                "sticky left-0 z-10 border-r font-medium max-sm:px-2 max-sm:text-xs/4 max-sm:break-all max-sm:whitespace-normal",
              isQuantity && "max-sm:sticky max-sm:right-0 max-sm:border-l",
              isQuantity && !editor && "max-sm:z-10",
              isEditable && "cursor-text",
              isQuantity && edit && "bg-muted",
              isQuantity &&
                editor &&
                "relative z-15 overflow-visible bg-background px-1",
            )}
          >
            {isQuantity && (editor || edit) ? (
              editor || (edit && <EditedQuantity edit={edit} />)
            ) : cell.column.id === "status" && (edit || original.deleted) ? (
              <EditedStatus row={original} edit={edit} />
            ) : (
              <FlexRender cell={cell} />
            )}
          </Cell>
        );
      })}
    </tr>
  );
});

function EditedStatus({
  row,
  edit,
}: {
  row: StockTableRow["original"];
  edit: StockEdit | undefined;
}) {
  const status = stockStatus(row, edit);
  const current = edit?.row.available;
  return (
    <StockStatusBadge
      status={status}
      detail={
        status === "changed" && typeof current === "number"
          ? formatCount(current)
          : undefined
      }
    />
  );
}
