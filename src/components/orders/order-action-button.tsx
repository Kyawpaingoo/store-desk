"use client";

import { useRef, useState, type ComponentProps } from "react";
import { ConfirmDialog, type ConfirmTexts } from "@/components/confirm-dialog";
import { checkInput } from "@/components/forms/input-errors";
import { NoteField } from "@/components/forms/note-field";
import { RequestError } from "@/components/request";
import { useWrite, type WriteRequest } from "@/hooks/use-write";
import {
  orderActionSchema,
  orderRejectSchema,
  type PurchaseOrderView,
} from "@/modules/purchasing/purchase-order";
import { describeOrderError } from "./order-error";
import { OrderError } from "./order-error-message";

/** What every action needs from the page of the order. */
export interface OrderActionContext {
  order: PurchaseOrderView;
  /** False while there are edits that are not saved. */
  canAct: boolean;
  onReload: () => void;
  /** Called after a dialog closed whose button can be gone. */
  onFocusOrder: () => void;
}

interface OrderActionButtonProps<Answer> {
  context: OrderActionContext;
  /** After `/api/purchase-orders/:id/`. */
  path: string;
  method?: WriteRequest["method"];
  texts: ConfirmTexts;
  /** The title of an error, such as "Not approved". */
  failedTitle: string;
  note?: { label: string; isRequired: boolean };
  variant?: ComponentProps<typeof ConfirmDialog>["variant"];
  onDone: (answer: Answer) => void;
  /** Called instead of `onFocusOrder` when the action succeeded. */
  onFocusResult?: () => void;
}

export function OrderActionButton<Answer>({
  context: { order, canAct, onReload, onFocusOrder },
  path,
  method = "POST",
  texts,
  failedTitle,
  note,
  variant,
  onDone,
  onFocusResult = onFocusOrder,
}: OrderActionButtonProps<Answer>) {
  const [isOpen, setIsOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteError, setNoteError] = useState<string>();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const focusAfterClose = useRef<(() => void) | null>(null);
  const { send, clearError, isPending, error } = useWrite<Answer>({
    url: `/api/purchase-orders/${order.id}/${path}`,
    method,
  });

  function changeOpen(open: boolean) {
    if (open) focusAfterClose.current = null;
    clearError();
    setNoteError(undefined);
    setIsOpen(open);
  }

  function showNoteError(message: string | undefined) {
    setNoteError(message);
    if (message) noteRef.current?.focus();
  }

  function confirm() {
    const { version } = order;
    const body = note ? { version, note: noteText } : { version };
    if (note) {
      const schema = note.isRequired ? orderRejectSchema : orderActionSchema;
      const errors = checkInput(schema, body);
      showNoteError(errors.note);
      if (errors.note) return;
    }
    send(body, {
      onSuccess: (answer) => {
        focusAfterClose.current = onFocusResult;
        setIsOpen(false);
        setNoteText("");
        onDone(answer);
      },
      onError: (failure) => {
        if (failure instanceof RequestError) showNoteError(failure.fields.note);
      },
    });
  }

  return (
    <ConfirmDialog
      texts={texts}
      variant={variant}
      canOpen={canAct}
      isOpen={isOpen}
      isPending={isPending}
      onOpenChange={changeOpen}
      onConfirm={confirm}
      firstFieldRef={note?.isRequired ? noteRef : undefined}
      onClosed={() => {
        focusAfterClose.current?.();
        return focusAfterClose.current !== null;
      }}
    >
      {note && (
        <NoteField
          ref={noteRef}
          label={note.label}
          isRequired={note.isRequired}
          isReadOnly={isPending}
          value={noteText}
          error={noteError}
          onChange={setNoteText}
        />
      )}
      {error && (
        <OrderError
          message={describeOrderError(error, failedTitle)}
          reloadLabel="Load the latest version"
          onReload={() => {
            focusAfterClose.current = onFocusOrder;
            clearError();
            setIsOpen(false);
            onReload();
          }}
        />
      )}
    </ConfirmDialog>
  );
}
