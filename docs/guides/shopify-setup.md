# Shopify setup guide

Follow the stages in order. Each ends with a check. Do staging first, all the way to stage 7, then repeat stages 1 to 6 for production.

You need a Shopify account that can use the [Dev Dashboard](https://dev.shopify.com/dashboard) and has permission to develop apps. Labels below were checked against Shopify's documentation on 27 December 2026 and may change.

> **Keep secrets private.** Never paste a client secret or access token into chat, a commit, a screenshot or an issue.

## 1. Create the development stores

1. Log in to the Dev Dashboard. If you have several organisations, pick one and use it for everything. An app can only get a token for a store in its own organisation.
2. Select **Stores** in the left sidebar, then **Create store**, then **Dev**.
3. Name it, for example `stockdesk-staging`. The name sets the `myshopify.com` address, which **cannot be changed later**.
4. Choose the **Basic** plan.
5. Leave **Test a feature preview** off.
6. Select **Create store**, then log in to it.
7. Later, repeat with a name such as `stockdesk-production`.

**Check:** the store admin opens, and you have written down the full address, such as `stockdesk-staging.myshopify.com`.

Development stores always have a password page and cannot take real payments. That is fine here.

## 2. Add locations and products

1. In the store admin, open **Settings**, then **Locations**. Make sure there are two active locations, for example "Main warehouse" and "Shop floor".
2. Open **Products**, then **Import**, and upload the CSV from `docs/guides/assets/shopify-products.csv`. It is created in build step 5 and holds about 200 invented variants. Until then, add two or three products by hand.
3. For each product made by hand, turn on inventory tracking and enter a quantity at **both** locations.
4. Leave one product with tracking off, to test the "Not tracked" status.

**Check:** **Products**, then **Inventory** shows quantities at each location.

## 3. Create the app

Make one app per store.

1. In the Dev Dashboard, select **Apps**, then **Create app** at the top right.
2. Select **Start from Dev Dashboard**.
3. Name it `StockDesk Staging`, then select **Create**.
4. On the app's **Versions** page, fill in:

   | Field | Value |
   | --- | --- |
   | App URL | `https://shopify.dev/apps/default-app-home` |
   | Allowed redirection URL(s) | Leave empty |
   | Webhooks API version | `2026-10` |
   | Scopes | `read_products`, `read_inventory`, `write_inventory`, `read_locations` |

5. Select **Release**. An app cannot be installed without a released version.

**Check:** the **Versions** page shows a released version with exactly those four scopes.

## 4. Turn on bulk queries

1. Open the app and go to **Settings**, then **Access requests**.
2. Next to **Bulk queries**, select **Enable bulk queries**. Access is immediate, with no review.

**Check:** the button now reads **Disable bulk queries**.

If the app runs no bulk operation for 31 days, Shopify turns this off and you must enable it again.

## 5. Install the app

1. Open the app. On the **Installs** card, select **Install app**.
2. In the new tab, select the matching store. Staging app with staging store, always.
3. Review the scopes and select **Install**.

**Check:** the store appears on the app's **Installs** card.

## 6. Save the credentials

1. In the app, open **Settings** and copy the **Client ID** and **Client secret**.
2. In the project folder, copy `.env.example` to `.env.local` if you have not already. `.env.example` is created in build step 1.
3. Fill in:

   ```text
   SHOPIFY_STORE_DOMAIN=stockdesk-staging.myshopify.com
   SHOPIFY_CLIENT_ID=
   SHOPIFY_CLIENT_SECRET=
   SHOPIFY_API_VERSION=2026-10
   ```

   Write the domain without `https://` and without a slash at the end.

**Check:** `git status` does not list `.env.local`.

Only staging values belong on your computer. Production values go straight into the production hosting project.

## 7. Test the connection

These scripts are created in build step 4.

1. Run `bun run shopify:token`. It gets a token and prints the store name and granted scopes, never the token itself.
2. Run `bun run shopify:smoke`. It lists variants and shows the options for changing one stock number.
3. Follow its instructions to change one test variant, then look at that variant in the store admin.

**Check:** the admin shows the new quantity, and the inventory history for that variant names your app.

Tell Claude "Shopify staging is ready" when this passes. You do not need to share any values.

## 8. Register webhooks

Do this only after staging is deployed, because Shopify needs a public HTTPS address.

1. Run `bun run shopify:webhooks -- --url https://<your-staging-address>/api/webhooks/shopify`. This script is created in build step 9.
2. It subscribes to `inventory_levels/update`, `products/create`, `products/update` and `products/delete`, then lists what is active.
3. Change a stock number in the Shopify admin. It should appear in StockDesk within about 15 seconds of the webhook arriving.
4. Change a number in StockDesk. It should appear in the Shopify admin.

**Check:** both directions work, and the activity feed shows "Shopify" for the change you made in the admin.

## Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| `shop_not_permitted` | The app and store are in different organisations. Create the app in the store's organisation |
| Token request fails with an invalid client error | Wrong or mixed-up credentials. Copy both again from the same app |
| Token request returns 404 or a web page | `SHOPIFY_STORE_DOMAIN` is wrong. Use the `.myshopify.com` address |
| Access denied for a field | A scope is missing. Release a new version, then approve the new scopes in the store admin |
| Access denied for a bulk query | Repeat stage 4. It may have switched off after 31 days |
| Webhook returns 401 | The client secret belongs to another app, or was replaced |
| Webhooks stop arriving | Shopify removes a subscription after 8 failed deliveries in a row. Run stage 8 again |

## Later: Version 2

1. Release a new app version that adds `read_orders`.
2. Approve the new scope in the store admin. Existing installs do not update by themselves.
3. Orders are protected customer data. Development stores can read them without approval. A normal store would need Shopify's approval first.

## Sources

- [Create apps in the Dev Dashboard](https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard)
- [Development stores](https://shopify.dev/docs/apps/build/dev-dashboard/development-stores)
- [Client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant)
- [Bulk queries](https://shopify.dev/docs/api/usage/bulk-operations/queries)
- [Webhooks](https://shopify.dev/docs/apps/build/webhooks/subscribe)
- [Protected customer data](https://shopify.dev/docs/apps/launch/protected-customer-data)
