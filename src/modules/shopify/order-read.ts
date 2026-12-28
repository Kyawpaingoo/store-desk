import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import { checkOrderRange, orderSearch, ordersInRange } from "./order-range";
import type { OrderLine, OrderRange, ShopOrder } from "./shopify-client";
import { ShopifyError } from "./shopify-error";
import type { ShopifyTransport } from "./transport";

export const ORDER_ACCESS_MESSAGES = {
  ORDERS_SCOPE_MISSING:
    "The app may not read orders yet. Release an app version with the read_orders scope, then approve it in the store admin. See stage 9 of docs/guides/shopify-setup.md.",
  ORDERS_NOT_APPROVED:
    "Shopify holds back orders because the app has no access to protected customer data. In the Dev Dashboard, open the app, then Settings, then Access requests, and select Manage next to Protected customer data. See stage 9 of docs/guides/shopify-setup.md.",
};

// Shopify refuses a query that could cost more than 1,000 points. With an object at 1 point,
// 20 orders of 20 lines stay under that.
// Sorting by the creation time keeps the pages stable, because it never changes.
const ORDERS = graphql`
  query Orders($search: String!, $after: String) {
    orders(first: 20, after: $after, query: $search, sortKey: CREATED_AT) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        createdAt
        cancelledAt
        lineItems(first: 20) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            currentQuantity
            variant {
              id
            }
          }
        }
      }
    }
  }
`;

const ORDER_LINES = graphql`
  query OrderLines($id: ID!, $after: String) {
    order(id: $id) {
      lineItems(first: 100, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          currentQuantity
          variant {
            id
          }
        }
      }
    }
  }
`;

const pageInfoSchema = z
  .object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() })
  .refine(({ hasNextPage, endCursor }) => !hasNextPage || endCursor !== null)
  .transform(({ hasNextPage, endCursor }) => (hasNextPage ? endCursor : null));

const linesSchema = z.object({
  pageInfo: pageInfoSchema,
  nodes: z.array(
    z
      .object({
        currentQuantity: z.int(),
        variant: z.object({ id: z.string() }).nullable(),
      })
      .transform(({ currentQuantity, variant }) => ({
        variantId: variant?.id ?? null,
        units: currentQuantity,
      })),
  ),
});

const timeSchema = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));

const ordersSchema = z.object({
  orders: z.object({
    pageInfo: pageInfoSchema,
    nodes: z.array(
      z.object({
        id: z.string(),
        createdAt: timeSchema,
        cancelledAt: timeSchema.nullable(),
        lineItems: linesSchema,
      }),
    ),
  }),
});

const orderLinesSchema = z.object({
  order: z.object({ lineItems: linesSchema }),
});

export async function readOrders(
  send: ShopifyTransport,
  range: OrderRange,
): Promise<ShopOrder[]> {
  checkOrderRange(range);
  try {
    // Shopify ignores a filter it does not understand, so the times are checked here too.
    return ordersInRange(await readPages(send, orderSearch(range)), range);
  } catch (error) {
    throw explainRefusal(error);
  }
}

async function readPages(send: ShopifyTransport, search: string) {
  const orders: ShopOrder[] = [];
  let after: string | null = null;
  do {
    const { data }: { data: z.output<typeof ordersSchema> } = await send({
      document: ORDERS,
      variables: { search, after },
      schema: ordersSchema,
      kind: "read",
    });
    for (const { id, createdAt, cancelledAt, lineItems } of data.orders.nodes) {
      const lines = [
        ...lineItems.nodes,
        ...(await readMoreLines(send, id, lineItems.pageInfo)),
      ];
      orders.push({ createdAt, cancelled: cancelledAt !== null, lines });
    }
    after = data.orders.pageInfo;
  } while (after);
  return orders;
}

async function readMoreLines(
  send: ShopifyTransport,
  id: string,
  cursor: string | null,
) {
  const lines: OrderLine[] = [];
  let after = cursor;
  while (after) {
    const { data }: { data: z.output<typeof orderLinesSchema> } = await send({
      document: ORDER_LINES,
      variables: { id, after },
      schema: orderLinesSchema,
      kind: "read",
    });
    lines.push(...data.order.lineItems.nodes);
    after = data.order.lineItems.pageInfo;
  }
  return lines;
}

function explainRefusal(error: unknown) {
  if (!(error instanceof ShopifyError)) return error;
  if (error.code === "ACCESS_DENIED") return orderAccessError("ORDERS_SCOPE_MISSING");
  if (error.code === "NOT_APPROVED") return orderAccessError("ORDERS_NOT_APPROVED");
  return error;
}

export function orderAccessError(code: keyof typeof ORDER_ACCESS_MESSAGES) {
  return new ShopifyError(code, ORDER_ACCESS_MESSAGES[code]);
}
