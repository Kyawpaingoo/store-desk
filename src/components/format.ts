const numberFormat = new Intl.NumberFormat("en");

export function formatCount(count: number) {
  return numberFormat.format(count);
}

/** Groups the thousands of an amount such as "1234.50". It stays text, so nothing is rounded. */
export function formatAmount(amount: string) {
  return amount.replace(/\B(?=(\d{3})+(?!\d)(?=\.|$))/g, ",");
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();

export function formatDateTime(iso: string, timeZone: string) {
  let format = dateFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    });
    dateFormats.set(timeZone, format);
  }
  return format.format(new Date(iso));
}
