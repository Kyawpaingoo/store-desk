export const SALES_WINDOW_DAYS = 28;

const DAY_MS = 86_400_000;
// Local time is at most 14 hours ahead of UTC and 12 hours behind it.
const MAX_AHEAD_MS = 14 * 3_600_000;
const MAX_BEHIND_MS = 12 * 3_600_000;

export interface SalesWindow {
  from: Date;
  /** The start of today. Not included. */
  to: Date;
  /** Such as "2026-12-01". */
  firstDay: string;
  lastDay: string;
}

/** Returns a function that gives the date in the time zone, such as "2026-12-01". */
export function localDays(timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return (time: Date) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(time).map(({ type, value }) => [type, value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
}

/** The 28 complete days before today. A day on which the clock changes has 23 or 25 hours. */
export function salesWindow(now: Date, timeZone: string): SalesWindow {
  const dayOf = localDays(timeZone);
  const today = dayOf(now);
  const firstDay = addDays(today, -SALES_WINDOW_DAYS);
  return {
    from: startOfDay(firstDay, dayOf),
    to: startOfDay(today, dayOf),
    firstDay,
    lastDay: addDays(today, -1),
  };
}

export function firstDayOfWindow(lastDay: string) {
  return addDays(lastDay, 1 - SALES_WINDOW_DAYS);
}

function addDays(day: string, days: number) {
  return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Searches for the first moment of the day instead of assuming midnight, because in some zones the
 * clock goes from 00:00 straight to 01:00.
 */
function startOfDay(day: string, dayOf: (time: Date) => string) {
  const utcMidnight = Date.parse(day);
  let before = utcMidnight - MAX_AHEAD_MS - 1;
  let start = utcMidnight + MAX_BEHIND_MS + 3_600_000;
  while (start - before > 1) {
    const middle = Math.floor((before + start) / 2);
    if (dayOf(new Date(middle)) < day) before = middle;
    else start = middle;
  }
  return new Date(start);
}
