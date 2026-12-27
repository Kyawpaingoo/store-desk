import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import type { SetStockResult, StockChange } from "./shopify-client";
import { ShopifyError } from "./shopify-error";
import { parseStockChange } from "./stock-change";
import type { ShopifyTransport } from "./transport";

// Int! on changeFromQuantity matters: Shopify turns the stale check off when it is null.
const SET_STOCK = graphql`
  mutation SetStock(
    $idempotencyKey: String!
    $inventoryItemId: ID!
    $locationId: ID!
    $quantity: Int!
    $changeFromQuantity: Int!
  ) {
    inventorySetQuantities(
      input: {
        name: "available"
        reason: "correction"
        quantities: [
          {
            inventoryItemId: $inventoryItemId
            locationId: $locationId
            quantity: $quantity
            changeFromQuantity: $changeFromQuantity
          }
        ]
      }
    ) @idempotent(key: $idempotencyKey) {
      inventoryAdjustmentGroup {
        createdAt
      }
      userErrors {
        code
      }
    }
  }
`;

const setStockSchema = z.object({
  inventorySetQuantities: z.object({
    inventoryAdjustmentGroup: z
      .object({ createdAt: z.iso.datetime() })
      .nullable(),
    userErrors: z.array(z.object({ code: z.string().nullable() })),
  }),
});

export async function writeStock(
  send: ShopifyTransport,
  input: StockChange,
): Promise<SetStockResult> {
  const change = parseStockChange(input);

  let answer;
  try {
    const { data } = await send({
      document: SET_STOCK,
      variables: { ...change },
      schema: setStockSchema,
      kind: "write",
    });
    answer = data.inventorySetQuantities;
  } catch (error) {
    if (!(error instanceof ShopifyError)) throw error;
    return error.reason
      ? { status: "unknown", reason: error.reason }
      : { status: "not_run", code: error.code };
  }

  const [userError] = answer.userErrors;
  if (userError) return resultFromCode(userError.code);

  const group = answer.inventoryAdjustmentGroup;
  if (!group && change.quantity !== change.changeFromQuantity) {
    return { status: "unknown", reason: "unreadable_response" };
  }
  return {
    status: "applied",
    changedAt: group ? new Date(group.createdAt) : null,
  };
}

// https://shopify.dev/docs/api/admin-graphql/2026-10/enums/InventorySetQuantitiesUserErrorCode
function resultFromCode(code: string | null): SetStockResult {
  switch (code) {
    case "CHANGE_FROM_QUANTITY_STALE":
      return { status: "stale" };
    case "IDEMPOTENCY_CONCURRENT_REQUEST":
      return { status: "unknown", reason: "concurrent_request" };
    default:
      return { status: "rejected", code: code ?? "UNSPECIFIED" };
  }
}
