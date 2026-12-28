import { PencilIcon, Undo2Icon } from "lucide-react";
import { formatCount } from "@/components/format";
import { Button } from "@/components/ui/button";
import { editProblem, type StockEdit } from "./stock-edits";
import { describeRow } from "./stock-row";

/** The grid handles the click on every button with this attribute. */
export const CLEAR_EDIT_ATTRIBUTE = "data-clear-edit";

export function EditedQuantity({ edit }: { edit: StockEdit }) {
  return (
    <span className="flex items-center justify-end gap-1.5">
      <PencilIcon
        aria-hidden="true"
        className="size-3 shrink-0 text-muted-foreground max-sm:hidden"
      />
      <span className="truncate text-muted-foreground">
        <span className="sr-only">Edited, was </span>
        <span className="line-through">{formatCount(edit.fromQuantity)}</span>
      </span>
      <span className="font-semibold">
        <span className="sr-only">, now </span>
        {formatCount(edit.toQuantity)}
      </span>
      {editProblem(edit) && (
        <span className="sr-only">. This edit cannot be saved.</span>
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        tabIndex={-1}
        className="-mr-2"
        aria-label={`Clear the edit of ${describeRow(edit.row)}`}
        {...{ [CLEAR_EDIT_ATTRIBUTE]: "" }}
      >
        <Undo2Icon aria-hidden="true" />
      </Button>
    </span>
  );
}
