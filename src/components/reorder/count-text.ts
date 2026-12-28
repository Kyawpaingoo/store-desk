import { formatCount } from "@/components/format";

/** For example "1 order" or "1,200 orders". */
export function countText(count: number, noun: string) {
  return `${formatCount(count)} ${noun}${count === 1 ? "" : "s"}`;
}
