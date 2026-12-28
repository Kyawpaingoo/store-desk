"use client";

import {
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { flushSync } from "react-dom";
import type { z } from "zod";
import { BatchError } from "@/components/batches/batch-error";
import { RequestError } from "@/components/request";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useWrite, type WriteRequest } from "@/hooks/use-write";
import {
  checkInput,
  describeWriteError,
  type FieldErrors,
} from "./input-errors";

interface FormProps<Answer> {
  request: WriteRequest;
  schema: z.ZodType;
  readInput: (data: FormData) => unknown;
  submitLabel: string;
  onSaved?: (answer: Answer) => void;
  children: (errors: FieldErrors) => ReactNode;
}

interface FormDialogProps<Answer> extends FormProps<Answer> {
  /** The button that opens the dialog. */
  trigger: ReactElement;
  title: string;
  description: ReactNode;
}

export function FormDialog<Answer>({
  trigger,
  title,
  description,
  onSaved,
  ...form
}: FormDialogProps<Answer>) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        // A click beside the dialog would lose what was typed.
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogForm<Answer>
          {...form}
          onSaved={(answer) => {
            setIsOpen(false);
            onSaved?.(answer);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function DialogForm<Answer>({
  request,
  schema,
  readInput,
  submitLabel,
  onSaved,
  children,
}: FormProps<Answer>) {
  const formRef = useRef<HTMLFormElement>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const { send, clearError, isPending, error } = useWrite<Answer>(request);

  function showErrors(errors: FieldErrors) {
    flushSync(() => setFieldErrors(errors));
    formRef.current
      ?.querySelector<HTMLElement>("[aria-invalid=true]")
      ?.focus();
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = readInput(new FormData(event.currentTarget));
    const errors = checkInput(schema, input);
    clearError();
    showErrors(errors);
    if (Object.keys(errors).length > 0) return;
    send(input, {
      onSuccess: onSaved,
      onError: (failure) => {
        if (failure instanceof RequestError) showErrors(failure.fields);
      },
    });
  }

  return (
    // Without `noValidate`, because only the browser can tell a half-typed date from an empty one.
    <form ref={formRef} className="flex flex-col gap-4" onSubmit={submit}>
      {children(fieldErrors)}
      {error && <BatchError message={describeWriteError(error, "Not saved")} />}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">Cancel</Button>
        </DialogClose>
        <Button type="submit" aria-disabled={isPending}>
          {isPending ? "Saving..." : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
