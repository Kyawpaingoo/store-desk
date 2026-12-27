"use client";

import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";
import { describeStockError } from "./stock-error";
import { useStockEdits } from "./stock-edits-provider";

/** Shown above rows that stay in the page, because they can hold edits. */
export function StockRefusal({ error }: { error: Error }) {
  const { edits } = useStockEdits();
  const { title, text, action } = describeStockError(error);

  if (action !== "signIn") return <Message title={title} text={text} isError />;

  return (
    <Message
      title={title}
      text={
        edits.size > 0
          ? "Sign in again in a new tab, then come back here. Your edits stay in this tab."
          : text
      }
      isError
    >
      <Button variant="outline" asChild>
        <a href="/sign-in" target="_blank" rel="noreferrer">
          Sign in in a new tab
        </a>
      </Button>
    </Message>
  );
}
