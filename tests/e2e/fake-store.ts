import { createServer } from "node:http";
import { text } from "node:stream/consumers";
import type { SetStockResult, ShopOrder } from "@/modules/shopify/shopify-client";
import { FakeShopify } from "../support/fake-shopify";
import type { generateStock } from "./stock-data";
import { FAKE_STORE_URL, type StoreCommand } from "./store-commands";

/** Answers the token request and the operations of a save and of the sales job, as Shopify does. */
export function startFakeStore({
  locations,
  variants,
  stockLevels,
  orders = [],
}: ReturnType<typeof generateStock> & { orders?: ShopOrder[] }) {
  const itemIds = new Map(
    variants.map(({ id, shopifyInventoryItemId }) => [id, shopifyInventoryItemId]),
  );
  const locationIds = new Map(
    locations.map(({ id, shopifyLocationId }) => [id, shopifyLocationId]),
  );
  const fake = new FakeShopify(
    stockLevels.map(({ variantId, locationId, available }) => ({
      inventoryItemId: itemIds.get(variantId) ?? "",
      locationId: locationIds.get(locationId) ?? "",
      available,
    })),
  );

  async function answer(path: string, body: string) {
    if (path === "/admin/oauth/access_token") {
      return { access_token: "fake-token", expires_in: 86_399 };
    }
    const input = JSON.parse(body);
    if (path === "/test") {
      const { change, failNextWrite } = input as StoreCommand;
      if (change) fake.changeInShopify(change, change.available);
      if (failNextWrite) fake.failNextWrite(failNextWrite);
      return { appliedCount: fake.appliedCount };
    }
    if (input.query.includes("mutation SetStock")) {
      return writeAnswer(await fake.setStock(input.variables));
    }
    if (input.query.includes("query StockAtLocation")) {
      const level = await fake.readStock(input.variables);
      return {
        data: {
          inventoryItem: {
            inventoryLevel: level && {
              updatedAt: level.updatedAt.toISOString(),
              quantities: [{ quantity: level.available }],
            },
          },
        },
      };
    }
    if (input.query.includes("query Shop {")) {
      const { name, timeZone, scopes } = await fake.getShop();
      return {
        data: {
          shop: { name, ianaTimezone: timeZone },
          currentAppInstallation: {
            accessScopes: scopes.map((handle) => ({ handle })),
          },
        },
      };
    }
    // One page with every order, because the client checks the times itself.
    if (input.query.includes("query Orders(")) {
      return { data: { orders: onePage(orders.map(toOrderNode)) } };
    }
    return null;
  }

  const server = createServer((request, response) => {
    void text(request)
      .then((body) => answer(request.url ?? "", body))
      .then((result) => {
        response.writeHead(result ? 200 : 500, {
          "Content-Type": "application/json",
          "X-Shopify-API-Version": "2026-10",
        });
        response.end(JSON.stringify(result));
      });
  });
  server.listen(new URL(FAKE_STORE_URL).port);

  return {
    env: {
      FAKE_STORE_URL,
      SHOPIFY_STORE_DOMAIN: "fake-store.myshopify.com",
      SHOPIFY_CLIENT_ID: "fake-client",
      SHOPIFY_CLIENT_SECRET: "fake-secret",
      SHOPIFY_API_VERSION: "2026-10",
    },
  };
}

function toOrderNode({ createdAt, cancelled, lines }: ShopOrder, index: number) {
  return {
    id: `gid://shopify/Order/${index + 1}`,
    createdAt: createdAt.toISOString(),
    cancelledAt: cancelled ? createdAt.toISOString() : null,
    lineItems: onePage(
      lines.map(({ variantId, units }) => ({
        currentQuantity: units,
        variant: variantId === null ? null : { id: variantId },
      })),
    ),
  };
}

function onePage<Node>(nodes: Node[]) {
  return { pageInfo: { hasNextPage: false, endCursor: null }, nodes };
}

/** Null stands for a server error, which leaves the result unknown. */
function writeAnswer(result: SetStockResult) {
  switch (result.status) {
    case "unknown":
      return null;
    case "not_run":
      return { errors: [{ extensions: { code: "ACCESS_DENIED" } }] };
    case "applied":
      return setStockAnswer([], {
        createdAt: (result.changedAt ?? new Date()).toISOString(),
      });
    case "stale":
      return setStockAnswer([{ code: "CHANGE_FROM_QUANTITY_STALE" }]);
    case "rejected":
      return setStockAnswer([{ code: result.code }]);
  }
}

function setStockAnswer(
  userErrors: { code: string }[],
  inventoryAdjustmentGroup: { createdAt: string } | null = null,
) {
  return {
    data: { inventorySetQuantities: { inventoryAdjustmentGroup, userErrors } },
  };
}
