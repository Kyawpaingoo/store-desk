import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import type { ShopLocation } from "./shopify-client";
import { inventoryItemIdSchema } from "./stock-change";
import type { ShopifyTransport } from "./transport";

const VARIANTS = graphql`
  query Variants($first: Int!, $query: String) {
    productVariants(first: $first, query: $query) {
      pageInfo {
        hasNextPage
      }
      nodes {
        sku
        title
        product {
          title
        }
        inventoryItem {
          id
          tracked
          duplicateSkuCount
        }
      }
    }
  }
`;

const VARIANT_OF_ITEM = graphql`
  query VariantOfItem($inventoryItemId: ID!) {
    inventoryItem(id: $inventoryItemId) {
      id
      sku
      tracked
      duplicateSkuCount
      variants(first: 1) {
        nodes {
          title
          product {
            title
          }
        }
      }
    }
  }
`;

// Every location is listed, so a stock level never points at an unknown one. Shopify's name
// for the locations of fulfilment services is "legacy".
const LOCATIONS = graphql`
  query Locations($after: String) {
    locations(
      first: 100
      after: $after
      includeInactive: true
      includeLegacy: true
    ) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        name
        isActive
      }
    }
  }
`;

const itemFields = {
  id: z.string(),
  tracked: z.boolean(),
  duplicateSkuCount: z.int(),
};
const titleFields = {
  title: z.string(),
  product: z.object({ title: z.string() }),
};

const variantsSchema = z.object({
  productVariants: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    nodes: z.array(
      z.object({
        ...titleFields,
        sku: z.string().nullable(),
        inventoryItem: z.object(itemFields),
      }),
    ),
  }),
});

const variantOfItemSchema = z.object({
  inventoryItem: z
    .object({
      ...itemFields,
      sku: z.string().nullable(),
      variants: z.object({ nodes: z.array(z.object(titleFields)) }).nullable(),
    })
    .nullable(),
});

const locationsSchema = z.object({
  locations: z.object({
    pageInfo: z.object({
      hasNextPage: z.boolean(),
      endCursor: z.string().nullable(),
    }),
    nodes: z.array(
      z.object({ id: z.string(), name: z.string(), isActive: z.boolean() }),
    ),
  }),
});

export interface CatalogVariant {
  inventoryItemId: string;
  sku: string;
  title: string;
  tracked: boolean;
  /** How many other inventory items have the same SKU. */
  otherItemsWithSku: number;
}

export async function listVariants(send: ShopifyTransport, first: number) {
  return (await readVariants(send, first)).variants;
}

export async function findVariantsBySku(send: ShopifyTransport, sku: string) {
  const { variants, hasMore } = await readVariants(
    send,
    100,
    `sku:'${sku.replace(/[\\']/g, "\\$&")}'`,
  );
  // Too many matches to compare, so the caller must not treat one of them as the only one.
  if (hasMore) throw new Error(`Too many variants match the SKU ${sku}.`);
  // Shopify's search ignores case and can match part of a SKU.
  return variants.filter((variant) => variant.sku === sku);
}

export async function findVariantByItem(
  send: ShopifyTransport,
  inventoryItemId: string,
): Promise<CatalogVariant | null> {
  const { data } = await send({
    document: VARIANT_OF_ITEM,
    variables: { inventoryItemId: inventoryItemIdSchema.parse(inventoryItemId) },
    schema: variantOfItemSchema,
    kind: "read",
  });
  const item = data.inventoryItem;
  if (!item) return null;
  const [variant] = item.variants?.nodes ?? [];
  return toCatalogVariant(item, item.sku, variant);
}

export async function listLocations(
  send: ShopifyTransport,
): Promise<ShopLocation[]> {
  const locations: ShopLocation[] = [];
  let after: string | null = null;
  do {
    const { data } = await readLocationPage(send, after);
    const { nodes, pageInfo } = data.locations;
    locations.push(
      ...nodes.map(({ id, name, isActive }) => ({ id, name, active: isActive })),
    );
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after !== null);
  return locations;
}

function readLocationPage(send: ShopifyTransport, after: string | null) {
  return send({
    document: LOCATIONS,
    variables: { after },
    schema: locationsSchema,
    kind: "read",
  });
}

async function readVariants(
  send: ShopifyTransport,
  first: number,
  query?: string,
) {
  const { data } = await send({
    document: VARIANTS,
    variables: { first, query },
    schema: variantsSchema,
    kind: "read",
  });
  const { nodes, pageInfo } = data.productVariants;
  return {
    hasMore: pageInfo.hasNextPage,
    variants: nodes.map((node) =>
      toCatalogVariant(node.inventoryItem, node.sku, node),
    ),
  };
}

function toCatalogVariant(
  item: { id: string; tracked: boolean; duplicateSkuCount: number },
  sku: string | null,
  titles?: { title: string; product: { title: string } },
): CatalogVariant {
  return {
    inventoryItemId: item.id,
    sku: sku ?? "",
    title: titles ? `${titles.product.title}, ${titles.title}` : "",
    tracked: item.tracked,
    otherItemsWithSku: item.duplicateSkuCount,
  };
}
