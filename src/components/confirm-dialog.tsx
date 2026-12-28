import type { ComponentProps, ReactNode, RefObject } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export interface ConfirmTexts {
  /** On the button that opens the dialog. */
  label: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  dismissLabel: string;
}

interface ConfirmDialogProps {
  texts: ConfirmTexts;
  variant?: ComponentProps<typeof Button>["variant"];
  canOpen?: boolean;
  isOpen: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  /** Where the focus goes first. Without it, the button that changes nothing gets it. */
  firstFieldRef?: RefObject<HTMLElement | null>;
  /** Called after the dialog closed. True when it has moved the focus itself. */
  onClosed: () => boolean;
  /** The fields and the error. */
  children?: ReactNode;
}

export function ConfirmDialog({
  texts,
  variant,
  canOpen = true,
  isOpen,
  isPending,
  onOpenChange,
  onConfirm,
  firstFieldRef,
  onClosed,
  children,
}: ConfirmDialogProps) {
  function changeOpen(open: boolean) {
    // Closing now would hide the answer.
    if (isPending || (open && !canOpen)) return;
    onOpenChange(open);
  }

  return (
    <AlertDialog open={isOpen} onOpenChange={changeOpen}>
      <AlertDialogTrigger asChild>
        <Button
          variant={variant}
          aria-disabled={!canOpen}
          className="aria-disabled:cursor-default aria-disabled:opacity-50"
        >
          {texts.label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onOpenAutoFocus={(event) => {
          if (!firstFieldRef?.current) return;
          event.preventDefault();
          firstFieldRef.current.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (onClosed()) event.preventDefault();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{texts.title}</AlertDialogTitle>
          <AlertDialogDescription>{texts.description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel
            aria-disabled={isPending}
            className="aria-disabled:cursor-default aria-disabled:opacity-50"
          >
            {texts.dismissLabel}
          </AlertDialogCancel>
          <Button aria-disabled={isPending} onClick={onConfirm}>
            {isPending ? texts.pendingLabel : texts.confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
