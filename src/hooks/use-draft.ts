"use client";

import { useEffect, useRef, useState } from "react";

const DELAY_MS = 300;

/**
 * Text that is applied shortly after typing stops. It follows `applied` when that changes
 * for another reason, such as the browser's Back button.
 */
export function useDraft(applied: string, apply: (text: string) => void) {
  const [draft, setDraft] = useState({ text: applied, applied, sent: applied });
  const timer = useRef<number | undefined>(undefined);

  if (draft.applied !== applied) {
    setDraft({
      text: draft.sent === applied ? draft.text : applied,
      applied,
      sent: applied,
    });
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function send(text: string) {
    window.clearTimeout(timer.current);
    setDraft((current) => ({ ...current, sent: text.trim() }));
    apply(text);
  }

  function change(text: string) {
    window.clearTimeout(timer.current);
    setDraft((current) => ({ ...current, text }));
    timer.current = window.setTimeout(() => send(text), DELAY_MS);
  }

  function reset() {
    window.clearTimeout(timer.current);
    setDraft((current) => ({ ...current, text: "", sent: "" }));
  }

  return { text: draft.text, change, sendNow: () => send(draft.text), reset };
}
