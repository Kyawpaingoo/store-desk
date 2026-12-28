import { formatCount } from "@/components/format";

export function formatDays(days: number) {
  return `${formatCount(days)} ${days === 1 ? "day" : "days"}`;
}
