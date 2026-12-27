"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useRef } from "react";
import { flushSync } from "react-dom";
import { formatCount } from "@/components/format";
import { Message } from "@/components/message";
import { DiscardEditsButton } from "@/components/stock/discard-edits-button";
import { isRefused } from "@/components/stock/stock-check";
import { NOTE_MAX_LENGTH } from "@/components/stock/stock-edits";
import {
  useStockEdits,
  useStockEditsDispatch,
} from "@/components/stock/stock-edits-provider";
import { useStockCheckError } from "@/hooks/use-stock-check";
import { StockRefusal } from "@/components/stock/stock-refusal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StockLocation } from "@/modules/stock/stock-query";
import { needsAttention, reviewLines, toStockSave } from "./review-lines";
import { ReviewSave } from "./review-save";
import { ReviewTable } from "./review-table";

export function ReviewScreen({ locations }: { locations: StockLocation[] }) {
  const id = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const { edits, note } = useStockEdits();
  const dispatch = useStockEditsDispatch();
  const checkError = useStockCheckError();
  const searchParams = useSearchParams();

  const lines = reviewLines(edits, locations);

  const focusSection = () => sectionRef.current?.focus();
  const stockLink = (
    <Button variant="outline" asChild>
      <Link href={{ pathname: "/", search: searchParams.toString() }}>
        Back to stock
      </Link>
    </Button>
  );

  function removeLine(index: number) {
    const { key } = lines[index];
    flushSync(() => dispatch({ type: "remove", keys: [key] }));
    const buttons =
      sectionRef.current?.querySelectorAll<HTMLElement>("[data-remove-line]");
    const next = buttons?.[Math.min(index, buttons.length - 1)];
    if (next) next.focus();
    else focusSection();
  }

  return (
    <section
      ref={sectionRef}
      aria-label="Changes to review"
      tabIndex={-1}
      className="flex flex-col items-stretch gap-4 outline-offset-4 outline-foreground focus-visible:outline-2"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p role="status" className="text-sm text-muted-foreground tabular-nums">
          {summary(lines.length, lines.filter(needsAttention).length)}
        </p>
        <div className="ml-auto flex items-center gap-2">
          {lines.length > 0 && (
            <DiscardEditsButton onDiscarded={focusSection} />
          )}
          {stockLink}
        </div>
      </div>

      {checkError &&
        (isRefused(checkError) ? (
          <StockRefusal error={checkError} />
        ) : (
          <p className="text-sm text-destructive">
            Could not check for newer numbers, so the Shopify column can be out
            of date. The next try is in a few seconds.
          </p>
        ))}

      {lines.length === 0 ? (
        <Message
          title="No changes to review"
          text="Edit quantities on the Stock page. They appear here until you close or reload this tab."
        />
      ) : (
        <>
          <ReviewTable lines={lines} onRemove={removeLine} />
          <div className="flex max-w-xl flex-col gap-1.5">
            <Label htmlFor={`${id}-note`}>Note (optional)</Label>
            <Input
              id={`${id}-note`}
              value={note}
              maxLength={NOTE_MAX_LENGTH}
              placeholder="Monthly count"
              autoComplete="off"
              aria-describedby={`${id}-note-length`}
              onChange={(event) =>
                dispatch({ type: "setNote", note: event.target.value })
              }
            />
            <p
              id={`${id}-note-length`}
              className="text-xs text-muted-foreground tabular-nums"
            >
              {note.length} of {NOTE_MAX_LENGTH} characters. The note applies to
              all lines.
            </p>
          </div>
          <ReviewSave
            save={toStockSave(lines, note)}
            lineCount={lines.length}
          />
        </>
      )}
    </section>
  );
}

function summary(lineCount: number, attentionCount: number) {
  if (lineCount === 0) return "No changes";
  const lines = `${formatCount(lineCount)} ${lineCount === 1 ? "change" : "changes"}`;
  if (attentionCount === 0) return lines;
  return `${lines}, ${formatCount(attentionCount)} ${attentionCount === 1 ? "needs" : "need"} attention`;
}
