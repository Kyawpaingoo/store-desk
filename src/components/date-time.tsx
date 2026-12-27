"use client";

import { formatDateTime } from "@/components/format";
import { useTimeZone } from "@/hooks/use-time-zone";

export function DateTime({ iso }: { iso: string }) {
  const timeZone = useTimeZone();

  return (
    <time dateTime={iso}>{timeZone && formatDateTime(iso, timeZone)}</time>
  );
}
