import type { SalesStatus } from "@/modules/sync/sales-status";

// These are days without a time, so they must not move to another time zone.
const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** For example "30 Nov 2026 to 27 Dec 2026". */
export function formatDays({
  firstDay,
  lastDay,
}: Pick<NonNullable<SalesStatus["lastSuccess"]>, "firstDay" | "lastDay">) {
  const [first, last] = [firstDay, lastDay].map((day) =>
    dayFormat.format(new Date(day)),
  );
  return `${first} to ${last}`;
}

export function salesSource({ lastSuccess }: SalesStatus) {
  return lastSuccess
    ? `Sales of ${formatDays(lastSuccess)}.`
    : "Sales are not known yet and count as 0 here, so the real need can be higher.";
}
