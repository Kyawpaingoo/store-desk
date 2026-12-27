"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  cleanWidths,
  parseWidths,
  type ColumnWidths,
} from "@/components/stock/column-widths";

const STORAGE_KEY = "stockdesk:stock-column-widths";

const listeners = new Set<() => void>();
// Holds the widths for this visit when the browser blocks storage.
let current: string | null | undefined;

function getSnapshot() {
  if (current === undefined) {
    try {
      current = localStorage.getItem(STORAGE_KEY);
    } catch {
      current = null;
    }
  }
  return current;
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    current = event.newValue;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function updateWidths(update: (widths: ColumnWidths) => ColumnWidths) {
  current = JSON.stringify(cleanWidths(update(parseWidths(getSnapshot()))));
  try {
    localStorage.setItem(STORAGE_KEY, current);
  } catch {
    // Storage is full or blocked. The widths still apply until the page closes.
  }
  for (const listener of listeners) listener();
}

export function useColumnWidths() {
  const stored = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const widths = useMemo(() => parseWidths(stored), [stored]);
  return [widths, updateWidths] as const;
}
