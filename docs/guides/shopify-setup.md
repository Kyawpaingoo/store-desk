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

**Check:** the store admin opens, and you have written down the real `.myshopify.com` address from **Settings**, then **Domains**. It can be different from the store name, for example `ab12cd-34.myshopify.com`.

Development stores always have a password page and cannot take real payments. That is fine here.

## 2. Add locations and products

Two files hold 48 invented products with 200 variants. Import them in this order, because Shopify's product file cannot set stock for a store with more than one location.

| File | Sets |
| --- | --- |
| [shopify-product.csv](assets/shopify-product.csv) | Products, variants, prices and tracking |
| [shopify-inventory.csv](assets/shopify-inventory.csv) | Stock at both locations |

**Locations**

1. In the store admin, open **Settings**, then **Locations**.
2. Rename the existing location to `Main warehouse`, then add a second one named `Shop floor`. Use these exact names, because the inventory file matches on them.

**Products**

1. Open **Products**, then select **Import**.
2. Select **Add file** and choose `shopify-product.csv`.
3. Select **Upload and continue**, check the preview, then select **Import products**.
4. Wait for Shopify's confirmation email.

**Stock**

1. Open **Products**, then **Inventory**, and select **Import**.
2. Select **Add file** and choose `shopify-inventory.csv`.
3. Select **Upload file**, check the summary, then select **Start import**.

The inventory file overwrites the stock of these sample products, so use it only on a development store.

**Check:** **Products**, then **Inventory** shows quantities at both locations. For example, search for "Harbor Tee".

If the inventory import rejects the file, select **Export** on the same page and choose **All locations** and all states. Copy the quantities into the **On hand (new)** column of that export and import it instead.

The data includes cases StockDesk must handle: sold-out and low stock, two candles sharing one SKU, "Gift Wrapping" and "Hem Alteration" with tracking off, and "Lantern Hoodie", which can be sold when out of stock.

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
2. In the project folder, copy `.env.example` to `.env.local` if you have not already. If `.env.local` already exists, edit it and keep its other values.
3. Fill in:

   ```text
   SHOPIFY_STORE_DOMAIN=<address from stage 1>.myshopify.com
   SHOPIFY_CLIENT_ID=
   SHOPIFY_CLIENT_SECRET=
   SHOPIFY_API_VERSION=2026-10
   ```

   Write the domain without `https://` and without a slash at the end.

**Check:** `git status` does not list `.env.local`.

Only staging values belong on your computer. Production values go straight into the production hosting project.

## 7. Test the connection

The output of these scripts holds no secrets, so you can share it.

1. Run `bun run shopify:token`. It gets a token and prints the store name, API version and granted scopes, never the token itself. It names any missing scope.
2. Run `bun run shopify:smoke`. It lists ten variants with their stock and changes nothing.
3. Plan one change. This also changes nothing:

   ```text
   bun run shopify:smoke --sku HARTEE-BLA-S --location "Main warehouse" --to 41
   ```

4. If the plan is right, run the command it prints. It ends in `--from=<old number> --to <new number> --apply`, and only `--apply` writes to the store. If the number has changed since the plan, nothing is written.
5. The script reads the number back and prints the command that restores the original. Look at the variant in the store admin, then run that command.

For a SKU that several variants share, use `--item <inventory item ID>` instead of `--sku`. The script lists the IDs.

`bun run shopify:check` compares every Shopify operation in the code with the 2026-10 schema and fails on deprecated fields. It only reads.

`bun run shopify:import-check` asks Shopify for the whole catalogue, the way an import does, and prints the counts. It changes no store data and saves nothing. It needs bulk queries, from stage 4.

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
| `Shopify is not connected` | The named variables are empty in `.env.local`. Repeat stage 6. The rest of the app works without them on your computer |
| `shop_not_permitted` | The app and store are in different organisations. Create the app in the store's organisation |
| `application_cannot_be_found`, or an invalid client error | Wrong or mixed-up credentials. Copy both again from the same app |
| Token request returns 404 or a web page | `SHOPIFY_STORE_DOMAIN` is wrong. Copy it from **Settings**, then **Domains** |
| Stock is 0 at one location after the import | The location name does not match the file. Correct the name, then import `shopify-inventory.csv` again |
| `read_inventory` is missing from the granted scopes | Normal. Shopify lists only `write_inventory`, which includes reading |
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
- [Product CSV files](https://help.shopify.com/en/manual/products/import-export/using-csv)
- [Inventory CSV files](https://help.shopify.com/en/manual/products/inventory/setup/inventory-csv)
- [Client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant)
- [Bulk queries](https://shopify.dev/docs/api/usage/bulk-operations/queries)
- [Webhooks](https://shopify.dev/docs/apps/build/webhooks/subscribe)
- [Protected customer data](https://shopify.dev/docs/apps/launch/protected-customer-data)
