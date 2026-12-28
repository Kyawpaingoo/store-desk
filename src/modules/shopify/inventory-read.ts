// The approved exception to docs/rules/no-deprecated.md. The replacement for InventoryLevel,
// InventoryLocationItem, needs API version 2027-01.
// https://shopify.dev/docs/apps/build/orders-fulfillment/inventory-management-apps
import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import type {
  ImportedLevel,
  ImportedVariant,
  ShopProduct,
  StockPosition,
  StockReading,
} from "./shopify-client";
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

const PRODUCT = graphql`
  query ProductStock($id: ID!, $after: String) {
    product(id: $id) {
      title
      variants(first: 50, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          id
          sku
          title
          inventoryItem {
            id
            tracked
            inventoryLevels(first: 10) {
              nodes {
                updatedAt
                location {
                  id
                }
                quantities(names: ["available"]) {
                  quantity
                }
              }
            }
          }
        }
      }
    }
  }
`;

// A bulk query ignores page sizes, so every location of a variant is exported. Without
// includeInactive, a location where the item is no longer stocked is left out.
export const IMPORT_QUERY = graphql`
  query StockImport {
    productVariants {
      edges {
        node {
          id
          sku
          title
          product {
            id
            title
          }
          inventoryItem {
            id
            tracked
            inventoryLevels {
              edges {
                node {
                  id
                  updatedAt
                  location {
                    id
                  }
                  quantities(names: ["available"]) {
                    quantity
                  }
                }
              }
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

const variantIdSchema = z
  .string()
  .regex(/^gid:\/\/shopify\/ProductVariant\/\d+$/);

const productIdSchema = z.string().regex(/^gid:\/\/shopify\/Product\/\d+$/);

const productSchema = z.object({
  product: z
    .object({
      title: z.string(),
      variants: z.object({
        pageInfo: z.object({
          hasNextPage: z.boolean(),
          endCursor: z.string().nullable(),
        }),
        nodes: z.array(
          z.object({
            id: variantIdSchema,
            sku: z.string().nullable(),
            title: z.string(),
            inventoryItem: z.object({
              id: inventoryItemIdSchema,
              tracked: z.boolean(),
              inventoryLevels: z.object({
                nodes: z.array(
                  z.object({
                    updatedAt: z.iso.datetime(),
                    location: z.object({ id: locationIdSchema }),
                    quantities: quantitiesSchema,
                  }),
                ),
              }),
            }),
          }),
        ),
      }),
    })
    .nullable(),
});

const importRowSchema = z.union([
  z
    .object({
      id: variantIdSchema,
      sku: z.string().nullable(),
      title: z.string(),
      product: z.object({
        id: productIdSchema,
        title: z.string(),
      }),
      inventoryItem: z.object({
        id: inventoryItemIdSchema,
        tracked: z.boolean(),
      }),
    })
    .transform(({ id, sku, title, product, inventoryItem }) => ({
      variant: {
        variantId: id,
        inventoryItemId: inventoryItem.id,
        productId: product.id,
        sku: sku ?? "",
        productTitle: product.title,
        variantTitle: title,
        tracked: inventoryItem.tracked,
      } satisfies ImportedVariant,
    })),
  z
    .object({
      // Shopify names the variant here, although the levels hang under its inventory item.
      __parentId: variantIdSchema,
      updatedAt: z.iso.datetime(),
      location: z.object({ id: locationIdSchema }),
      quantities: quantitiesSchema,
    })
    .transform(({ __parentId, updatedAt, location, quantities }) => ({
      level: {
        variantId: __parentId,
        locationId: location.id,
        available: quantities[0].quantity,
        updatedAt: new Date(updatedAt),
      } satisfies ImportedLevel,
    })),
]);

/** Null when the row is neither a variant nor a stock level. */
export function parseImportRow(row: unknown) {
  return importRowSchema.safeParse(row).data ?? null;
}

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

export async function readProduct(
  send: ShopifyTransport,
  productId: string,
): Promise<ShopProduct | null> {
  const id = productIdSchema.parse(productId);
  const result: ShopProduct = { variants: [], levels: [] };
  let after: string | null = null;
  do {
    const product = await readProductPage(send, id, after);
    if (!product) return null;

    const { nodes, pageInfo } = product.variants;
    for (const { id: variantId, sku, title, inventoryItem } of nodes) {
      result.variants.push({
        variantId,
        inventoryItemId: inventoryItem.id,
        productId: id,
        sku: sku ?? "",
        productTitle: product.title,
        variantTitle: title,
        tracked: inventoryItem.tracked,
      });
      result.levels.push(
        ...inventoryItem.inventoryLevels.nodes.map(
          ({ updatedAt, location, quantities }) => ({
            variantId,
            locationId: location.id,
            available: quantities[0].quantity,
            updatedAt: new Date(updatedAt),
          }),
        ),
      );
    }
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after !== null);
  return result;
}

async function readProductPage(
  send: ShopifyTransport,
  id: string,
  after: string | null,
) {
  const { data } = await send({
    document: PRODUCT,
    variables: { id, after },
    schema: productSchema,
    kind: "read",
  });
  return data.product;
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
