"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { cn } from "@/lib/utils";
import type { Direction } from "./grid-navigation";
import { parseQuantity, QUANTITY_ERROR } from "./quantity";

export interface QuantityEditorProps {
  label: string;
  initialText: string;
  /** The user typed the first digit, so it replaces the number instead of selecting it. */
  isTyping: boolean;
  /** The quantity is null when the user did not change it. */
  onFinish: (quantity: number | null, direction: Direction | null) => void;
  onCancel: () => void;
  onRefused: (text: string) => void;
  onPasteColumn: (text: string) => void;
}

export function QuantityEditor({
  label,
  initialText,
  isTyping,
  onFinish,
  onCancel,
  onRefused,
  onPasteColumn,
}: QuantityEditorProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initialText);
  const [hasError, setHasError] = useState(false);

  useLayoutEffect(() => {
    const input = inputRef.current;
    input?.focus({ preventScroll: true });
    if (!isTyping) input?.select();
  }, [isTyping]);

  const isUntouched = !isTyping && text === initialText;

  function submit(direction: Direction) {
    const quantity = isUntouched ? null : parseQuantity(text);
    if (quantity === null && !isUntouched) setHasError(true);
    else onFinish(quantity, direction);
  }

  function handleKeyDown(event: KeyboardEvent) {
    // The arrow keys belong to the text here, not to the grid.
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") submit("down");
    else if (event.key === "Tab") submit(event.shiftKey ? "left" : "right");
    else if (event.key === "Escape") onCancel();
    else return;
    event.preventDefault();
  }

  function handleBlur(event: FocusEvent) {
    // Another window took the focus, and the input gets it back.
    if (document.activeElement === event.target) return;
    const quantity = isUntouched ? null : parseQuantity(text);
    if (quantity === null && !isUntouched) onRefused(text);
    else onFinish(quantity, null);
  }

  function handlePaste(event: ClipboardEvent) {
    event.stopPropagation();
    const pasted = event.clipboardData.getData("text/plain");
    // The input would join the lines into one wrong number.
    if (!/[\r\n\t]/.test(pasted.trim())) return;
    event.preventDefault();
    onPasteColumn(pasted);
  }

  return (
    <>
      <input
        ref={inputRef}
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        aria-invalid={hasError}
        aria-describedby={hasError ? `${id}-error` : undefined}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setHasError(false);
        }}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        onPaste={handlePaste}
        className={cn(
          "h-7 w-full rounded-sm border border-input bg-background px-1.5 text-right text-base tabular-nums outline-2 outline-foreground sm:text-sm",
          hasError && "border-destructive outline-destructive",
        )}
      />
      {hasError && (
        <p
          id={`${id}-error`}
          role="alert"
          className="absolute top-full right-1 w-52 rounded-md border bg-popover p-2 text-left text-xs whitespace-normal text-destructive shadow-md"
        >
          {QUANTITY_ERROR}
        </p>
      )}
    </>
  );
}
