"use client";

import { useSyncExternalStore } from "react";

let timeZone: string | undefined;

function getTimeZone() {
  timeZone ??= new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return timeZone;
}

const subscribe = () => () => {};

/** Null while rendering on the server, which does not know the user's time zone. */
export function useTimeZone() {
  return useSyncExternalStore(subscribe, getTimeZone, () => null);
}
