"use client";

import { useRef, useState } from "react";
import { ConfirmDialog, type ConfirmTexts } from "@/components/confirm-dialog";
import { checkInput } from "@/components/forms/input-errors";
import { NoteField } from "@/components/forms/note-field";
import { Message } from "@/components/message";
import {
  supplierReplySchema,
  type SupplierReplyBody,
} from "@/modules/purchasing/supplier-order";
import type { SupplierErrorMessage } from "./supplier-error";

interface ReplyButtonProps {
  decision: SupplierReplyBody["decision"];
  token: string;
  number: string;
  isPending: boolean;
  error: SupplierErrorMessage | null;
  onOpen: () => void;
  onSend: (body: SupplierReplyBody, onSent: () => void) => void;
  /** Called after the reply was saved, because this button is gone then. */
  onFocusReply: () => void;
}

function replyTexts(
  decision: SupplierReplyBody["decision"],
  number: string,
): ConfirmTexts {
  return decision === "accepted"
    ? {
        label: "Accept order",
        title: `Accept ${number}?`,
        description:
          "You agree to deliver these items at these costs. You cannot change your answer here later.",
        confirmLabel: "Accept order",
        pendingLabel: "Sending...",
        dismissLabel: "Go back",
      }
    : {
        label: "Decline",
        title: `Decline ${number}?`,
        description:
          "Tell the store why. You cannot change your answer here later.",
        confirmLabel: "Decline order",
        pendingLabel: "Sending...",
        dismissLabel: "Go back",
      };
}

export function ReplyButton({
  decision,
  token,
  number,
  isPending,
  error,
  onOpen,
  onSend,
  onFocusReply,
}: ReplyButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const isSent = useRef(false);
  const isDecline = decision === "declined";

  function send() {
    if (isPending) return;
    const body: SupplierReplyBody = isDecline
      ? { token, decision, reason }
      : { token, decision };
    const { reason: problem } = checkInput(supplierReplySchema, body);
    setReasonError(problem);
    if (problem) {
      reasonRef.current?.focus();
      return;
    }
    onSend(body, () => {
      isSent.current = true;
      setIsOpen(false);
    });
  }

  return (
    <ConfirmDialog
      texts={replyTexts(decision, number)}
      variant={isDecline ? "outline" : "default"}
      isOpen={isOpen}
      isPending={isPending}
      onOpenChange={(open) => {
        onOpen();
        setReasonError(undefined);
        setIsOpen(open);
      }}
      onConfirm={send}
      firstFieldRef={isDecline ? reasonRef : undefined}
      onClosed={() => {
        if (isSent.current) onFocusReply();
        return isSent.current;
      }}
    >
      {isDecline && (
        <NoteField
          ref={reasonRef}
          label="Reason"
          isRequired
          isReadOnly={isPending}
          value={reason}
          error={reasonError}
          onChange={setReason}
        />
      )}
      {error && <Message title={error.title} text={error.text} isError />}
    </ConfirmDialog>
  );
}
