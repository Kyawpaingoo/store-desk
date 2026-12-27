import "server-only";
import { z } from "zod";
import { graphql } from "./graphql-document";
import type { ShopInfo } from "./shopify-client";
import type { ShopifyTransport } from "./transport";

const SHOP = graphql`
  query Shop {
    shop {
      name
      ianaTimezone
    }
    currentAppInstallation {
      accessScopes {
        handle
      }
    }
  }
`;

const shopSchema = z.object({
  shop: z.object({ name: z.string(), ianaTimezone: z.string() }),
  currentAppInstallation: z.object({
    accessScopes: z.array(z.object({ handle: z.string() })),
  }),
});

export async function readShop(send: ShopifyTransport): Promise<ShopInfo> {
  const { data, apiVersion } = await send({
    document: SHOP,
    schema: shopSchema,
    kind: "read",
  });
  return {
    name: data.shop.name,
    timeZone: data.shop.ianaTimezone,
    apiVersion,
    scopes: data.currentAppInstallation.accessScopes.map(
      ({ handle }) => handle,
    ),
  };
}
