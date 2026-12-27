// The approved exception to docs/rules/no-deprecated.md. The replacement for InventoryLevel,
// InventoryLocationItem, needs API version 2027-01.
// https://shopify.dev/docs/apps/build/orders-fulfillment/inventory-management-apps
import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import type { StockPosition, StockReading } from "./shopify-client";
import { inventoryItemIdSchema, locationIdSchema } from "./stock-change";
import type { ShopifyTransport } from "./transport";

const LISTED_LOCATIONS = 20;

const STOCK_AT_LOCATION = graphql`
  query StockAtLocation($inventoryItemId: ID!, $locationId: ID!) {
    inventoryItem(id: $inventoryItemId) {
      inventoryLevel(locationId: $locationId) {
        updatedAt
        quantities(names: ["available"]) {
          quantity
        }
      }
    }
  }
`;

const STOCK_OF_ITEMS = graphql`
  query StockOfItems($inventoryItemIds: [ID!]!, $locations: Int!) {
    nodes(ids: $inventoryItemIds) {
      ... on InventoryItem {
        id
        inventoryLevels(first: $locations) {
          nodes {
            location {
              name
            }
            quantities(names: ["available"]) {
              quantity
            }
          }
        }
      }
    }
  }
`;

const quantitiesSchema = z.tuple([z.object({ quantity: z.int() })]);

const stockAtLocationSchema = z.object({
  inventoryItem: z
    .object({
      inventoryLevel: z
        .object({
          // The inventory_levels/update webhook reports this time too.
          updatedAt: z.iso.datetime(),
          quantities: quantitiesSchema,
        })
        .nullable(),
    })
    .nullable(),
});

const stockOfItemsSchema = z.object({
  nodes: z.array(
    z
      .object({
        id: z.string(),
        inventoryLevels: z.object({
          nodes: z.array(
            z.object({
              location: z.object({ name: z.string() }),
              quantities: quantitiesSchema,
            }),
          ),
        }),
      })
      .nullable(),
  ),
});

export async function readStockAtLocation(
  send: ShopifyTransport,
  { inventoryItemId, locationId }: StockPosition,
): Promise<StockReading | null> {
  const { data } = await send({
    document: STOCK_AT_LOCATION,
    variables: {
      inventoryItemId: inventoryItemIdSchema.parse(inventoryItemId),
      locationId: locationIdSchema.parse(locationId),
    },
    schema: stockAtLocationSchema,
    kind: "read",
  });
  const level = data.inventoryItem?.inventoryLevel;
  if (!level) return null;
  return {
    available: level.quantities[0].quantity,
    updatedAt: new Date(level.updatedAt),
  };
}

export interface ItemStock {
  inventoryItemId: string;
  levels: { location: string; available: number }[];
}

export async function readStockOfItems(
  send: ShopifyTransport,
  inventoryItemIds: string[],
): Promise<ItemStock[]> {
  const { data } = await send({
    document: STOCK_OF_ITEMS,
    variables: { inventoryItemIds, locations: LISTED_LOCATIONS },
    schema: stockOfItemsSchema,
    kind: "read",
  });
  return data.nodes
    .filter((item) => item !== null)
    .map(({ id, inventoryLevels }) => ({
      inventoryItemId: id,
      levels: inventoryLevels.nodes.map(({ location, quantities }) => ({
        location: location.name,
        available: quantities[0].quantity,
      })),
    }));
}
