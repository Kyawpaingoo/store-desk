# Shopify setup guide

Follow the stages in order. Each ends with a check. You need one store and one app.

You need a Shopify account that can use the [Dev Dashboard](https://dev.shopify.com/dashboard) and has permission to develop apps. Labels below were checked against Shopify's documentation on 27 December 2026 and may change.

> **Keep secrets private.** Never paste a client secret or access token into chat, a commit, a screenshot or an issue.

## 1. Create the development store

1. Log in to the Dev Dashboard. If you have several organisations, pick one and use it for everything. An app can only get a token for a store in its own organisation.
2. Select **Stores** in the left sidebar, then **Create store**, then **Dev**.
3. Name it, for example `stockdesk`. The name sets the `myshopify.com` address, which **cannot be changed later**.
4. Choose the **Basic** plan.
5. Leave **Test a feature preview** off.
6. Select **Create store**, then log in to it.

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

1. In the Dev Dashboard, select **Apps**, then **Create app** at the top right.
2. Select **Start from Dev Dashboard**.
3. Name it `StockDesk`, then select **Create**.
4. On the app's **Versions** page, fill in:

   | Field | Value |
   | --- | --- |
   | App URL | `https://shopify.dev/apps/default-app-home` |
   | Allowed redirection URL(s) | Leave empty |
   | Webhooks API version | `2026-10` |
   | Scopes | `read_products`, `read_inventory`, `write_inventory`, `read_locations`. Stage 9 adds one more |

5. Select **Release**. An app cannot be installed without a released version.

**Check:** the **Versions** page shows a released version with exactly those four scopes.

## 4. Turn on bulk queries

1. Open the app and go to **Settings**, then **Access requests**.
2. Next to **Bulk queries**, select **Enable bulk queries**. Access is immediate, with no review.

**Check:** the button now reads **Disable bulk queries**.

If the app runs no bulk operation for 31 days, Shopify turns this off and you must enable it again.

## 5. Install the app

1. Open the app. On the **Installs** card, select **Install app**.
2. In the new tab, select your store.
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

## 8. Register webhooks

Do this only after StockDesk is deployed, because Shopify needs a public HTTPS address.

1. Run `bun run shopify:webhooks -- --url https://<your-address>/api/webhooks/shopify`. Without `--url` it only lists what is registered.
2. It subscribes to `inventory_levels/update`, `products/create`, `products/update` and `products/delete`, then lists what is active.
3. Change a stock number in the Shopify admin. It should appear in StockDesk within about 15 seconds of the webhook arriving.
4. Change a number in StockDesk. It should appear in the Shopify admin.

**Check:** both directions work, and `bun run shopify:webhooks` lists four webhooks. The activity feed, from build step 10, will show "Shopify" for the change you made in the admin.

## 9. Let the app read orders

Version 2 needs this for the sales history. Everything else works without it. StockDesk reads only the date of each order, whether it was cancelled, and its items. It never asks for a name, email, phone number or address.

There are three parts, and all three are needed.

**Release a new version of the app**

1. In the [Dev Dashboard](https://dev.shopify.com/dashboard), select **Apps**, then open the app that StockDesk uses. For the staging store it is `StockDesk Staging`.
2. Open **Versions**, then select **Create version**.
3. In **Scopes**, keep the four scopes that are there and add `read_orders`. The full list is `read_products`, `read_inventory`, `write_inventory`, `read_locations`, `read_orders`.
4. Leave the other fields as they are, then select **Release**.

**Allow order data**

Shopify counts every order as protected customer data, even when no customer detail is read. For an app used only on a development store there is no review and no waiting.

1. In the same app, open **Settings**, then **Access requests**.
2. Look for **Protected customer data**. The next step depends on what you see:

   | You see | Do this |
   | --- | --- |
   | A **Manage** button | Select it and continue with step 3 |
   | **Included by default**, or no such entry | Nothing. Go on to "Approve the new scope" |

3. Select **Customer data**, give the reason "Counting units sold per product to plan reorders", then select **Apply reasons**. If the page shows **Request access** instead, select that, and this part is done.
4. Do not select name, address, email or phone. StockDesk does not need them.
5. Fill in **Data protection details** truthfully, then select **Save**. Do not submit the app for review.

**Approve the new scope in the store**

A released version does not change a store that already has the app. Someone must approve it there.

1. Log in to the store admin and open the same app from **Apps**. Another app with a similar name does not count.
2. Shopify asks you to approve the new access. Check that it is about orders, then approve it.
3. If Shopify does not ask, go back to the app in the Dev Dashboard, select **Install app** on the **Installs** card and choose the same store.

**Check:** `bun run shopify:token` lists `read_orders` and prints a line such as `Orders in the last 28 days: 3, of which 1 cancelled.` It reads the orders but shows only these counts. Compare them with **Orders** in the store admin, including archived and cancelled orders.

**Test orders count as sales.** A development store cannot take real payments, so all its checkout orders are test orders. To make one, turn on Shopify's test payment gateway in the store's payment settings and buy something in the store.

Shopify gives this scope only the orders of the last 60 days. StockDesk uses 28, so that is enough.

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
| `The app may not read orders yet` | `read_orders` is not approved in the store. Repeat the first and last part of stage 9 |
| `Shopify holds back orders` | Repeat "Allow order data" in stage 9 |
| Access denied for a bulk query | Repeat stage 4. It may have switched off after 31 days |
| Webhook returns 401 | The client secret belongs to another app, or was replaced |
| Webhooks stop arriving | Shopify removes a subscription after 8 failed deliveries in a row. The daily correction registers it again, or run stage 8 yourself |

## Sources

- [Create apps in the Dev Dashboard](https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard)
- [Development stores](https://shopify.dev/docs/apps/build/dev-dashboard/development-stores)
- [Product CSV files](https://help.shopify.com/en/manual/products/import-export/using-csv)
- [Inventory CSV files](https://help.shopify.com/en/manual/products/inventory/setup/inventory-csv)
- [Client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant)
- [Bulk queries](https://shopify.dev/docs/api/usage/bulk-operations/queries)
- [Webhooks](https://shopify.dev/docs/apps/build/webhooks/subscribe)
- [Protected customer data](https://shopify.dev/docs/apps/launch/protected-customer-data)
- [Change the scopes of an app](https://shopify.dev/docs/apps/build/authentication-authorization/manage-access-scopes)
- [Orders query](https://shopify.dev/docs/api/admin-graphql/2026-10/queries/orders)
