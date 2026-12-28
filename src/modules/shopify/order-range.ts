import type { OrderRange } from "./shopify-client";

/** Whole seconds, widened outwards, because that is the format Shopify documents. */
export function orderSearch({ from, to }: OrderRange) {
  const start = Math.floor(from.getTime() / 1000);
  const end = Math.ceil(to.getTime() / 1000);
  return `created_at:>='${searchTime(start)}' created_at:<'${searchTime(end)}'`;
}

export function ordersInRange<Order extends { createdAt: Date }>(
  orders: Order[],
  { from, to }: OrderRange,
) {
  return orders.filter(({ createdAt }) => createdAt >= from && createdAt < to);
}

export function checkOrderRange({ from, to }: OrderRange) {
  if (!(from < to)) throw new RangeError("An order range must end after it starts.");
}

function searchTime(seconds: number) {
  return new Date(seconds * 1000).toISOString().replace(".000Z", "Z");
}
