# StockDesk project spec

Dec 26, 2026 · @Kyaw Paing Oo

StockDesk is a back office for one Shopify store. Staff edit stock in a fast grid, review the changes, and push them to Shopify without overwriting anyone else’s update.

## 1. Scope

Each version ships on its own and leaves the app usable.

| Version | Delivers | Skill it proves |
| --- | --- | --- |
| 1 | Shopify import, stock grid, review-and-save, conflict check, webhook sync, activity feed | Data grid, Shopify API, webhooks |
| 2 | Suppliers, sales history, reorder calculator, draft purchase orders in USD, GBP and THB | Calculation rules, rounding, currency |
| 3 | Approvals, expiring supplier link, notifications, “Low stock” theme label | Permissions, secure links, Liquid |

**Out of scope for all versions:** multiple stores, public App Store listing, AI forecasting, barcode scanning, partial deliveries, and payments.

StockDesk is a personal project running on Shopify development stores. Describe it that way in the README and on a resume.

## 2. Stack, structure and roles

| Area | Choice |
| --- | --- |
| App | Next.js App Router, TypeScript in strict mode |
| Database | PostgreSQL with Drizzle ORM and SQL migrations |
| Sign-in | Better Auth, email and password, database sessions |
| Grid | TanStack Table and TanStack Virtual |
| Validation | Zod on every request body, query and webhook payload |
| Decimal maths | decimal.js, never plain JavaScript numbers for money or rates |
| Tests | Vitest, Testcontainers for PostgreSQL, Playwright |
| Hosting | Vercel, with scheduled jobs through Vercel Cron |

### Folder structure

```text
src/
  app/                 pages and API routes
  modules/
    stock/             grid queries, batches, conflict handling
    shopify/           the only code that calls Shopify
    reorder/           pure calculation functions (V2)
    purchasing/        purchase orders, approvals, links (V2, V3)
    activity/          activity feed and notifications
  db/                  schema, migrations, seed
  lib/                 auth, env, logging, errors
theme/                 Liquid snippet and settings (V3)
tests/                 integration and end-to-end tests
```

### Rules for the code

- Route handlers only check the session, validate input and call a module.
- Modules own the business rules and database transactions.
- `modules/reorder` never imports the database or Shopify. It takes values and returns values.
- Tests replace the Shopify client with a fake that follows the same interface.

### Roles

| Action | Staff | Manager | Supplier link |
| --- | --- | --- | --- |
| View stock, edit and save batches | Yes | Yes | No |
| Create and submit purchase orders | Yes | Yes | No |
| Edit suppliers, reorder settings and exchange rates | No | Yes | No |
| Approve or reject a purchase order | No | Yes, not their own | No |
| Create or revoke a supplier link | No | Yes | No |
| View one order, accept or decline it | No | No | Yes |

Check permissions on the server for every request. Hiding a button is not a permission check.

## 3. Data model

Shopify owns the stock quantity. StockDesk keeps a local copy for speed, plus everything Shopify does not hold.

Conventions: UUID primary keys, `timestamptz` in UTC, money as `bigint` in minor units with a currency code, and rates as `numeric(18,8)`.

### Version 1 tables

| Table | Main columns | Constraints |
| --- | --- | --- |
| `users` and auth tables | Better Auth fields, `role` | `role` is `staff` or `manager` |
| `variants` | `shopify_variant_id`, `shopify_inventory_item_id`, `sku`, `product_title`, `variant_title`, `tracked`, `deleted_at` | Unique on each Shopify ID. SKU is not unique, because Shopify allows duplicates |
| `locations` | `shopify_location_id`, `name`, `active` | Unique Shopify ID |
| `stock_levels` | `variant_id`, `location_id`, `available`, `shopify_updated_at`, `synced_at` | Primary key on variant and location |
| `stock_batches` | `created_by`, `note`, `status`, `client_request_id` | Unique `client_request_id` |
| `stock_batch_lines` | `batch_id`, `variant_id`, `location_id`, `from_quantity`, `to_quantity`, `idempotency_key`, `status`, `shopify_quantity`, `error_code`, `attempts` | Unique on batch, variant and location. Unique `idempotency_key` |
| `webhook_receipts` | `webhook_id`, `topic`, `received_at` | Primary key on `webhook_id` |
| `sync_runs` | `type`, `status`, `started_at`, `finished_at`, `rows_changed`, `error` | One running sync per type |
| `activity_events` | `actor_id`, `type`, `entity_type`, `entity_id`, `data`, `created_at` | Insert only. Never updated or deleted |

### Version 2 tables

| Table | Main columns | Constraints |
| --- | --- | --- |
| `suppliers` | `name`, `email`, `currency`, `lead_time_days` | Currency is USD, GBP or THB |
| `supplier_items` | `supplier_id`, `variant_id`, `unit_cost_minor`, `carton_size`, `minimum_order`, `preferred` | One preferred supplier per variant. Carton size at least 1 |
| `reorder_settings` | `variant_id`, `safety_stock`, `cover_days` | Primary key on variant |
| `daily_sales` | `variant_id`, `sales_date`, `units` | Primary key on variant and date |
| `fx_rates` | `from_currency`, `to_currency`, `rate`, `effective_at`, `entered_by` | Rate above 0. Insert only |
| `purchase_orders` | `number`, `supplier_id`, `status`, `currency`, `freight_minor`, `duty_rate`, `total_minor`, `fx_snapshot`, `created_by`, `version` | Unique `number` |
| `purchase_order_lines` | `purchase_order_id`, `variant_id`, `quantity`, `unit_cost_minor`, `line_total_minor`, `freight_share_minor`, `duty_minor`, `suggestion` | Quantity above 0 |

### Version 3 tables

| Table | Main columns | Constraints |
| --- | --- | --- |
| `approvals` | `purchase_order_id`, `decision`, `decided_by`, `note`, `decided_at` | Insert only |
| `supplier_links` | `purchase_order_id`, `token_hash`, `expires_at`, `revoked_at`, `responded_at` | Unique `token_hash`. The raw token is never stored |
| `notifications` | `user_id`, `event_id`, `read_at` | Unique on user and event |

### Indexes to add from the start

- `variants (product_title, id)` and `variants (sku, id)` for sorting and paging.
- A trigram index on SKU and product title for search.
- `stock_levels (location_id, available, variant_id)` for the low stock filter.
- `activity_events (created_at desc, id desc)` for the feed.

## 4. Shopify integration

Pin the GraphQL Admin API to version **2026-10** and keep every Shopify call inside `modules/shopify`.

### Setup

1. Create two development stores, one for staging and one for production.
2. Create one app per store in the Dev Dashboard, in the same organisation as the store.
3. Request these scopes: `read_products`, `read_inventory`, `write_inventory`, `read_locations`. Version 2 adds `read_orders`.
4. Enable bulk queries for the app under Access requests.

### Access token

- Swap the client ID and secret for a token with the [client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant). The token lasts about 24 hours.
- Cache it in server memory and refresh it 10 minutes before it expires.
- On a 401 response, refresh once and retry once.
- This grant only works when the app and store share an organisation. A real client’s store would need a different sign-in flow.

### First import

Use a [bulk query](https://shopify.dev/docs/api/usage/bulk-operations/queries) that starts from product variants and nests inventory levels. Poll until it finishes, read the JSONL file line by line, and upsert 500 rows at a time. Child rows point to their variant through `__parentId`.

### Writing stock

Call [`inventorySetQuantities`](https://shopify.dev/docs/api/admin-graphql/latest/mutations/inventorySetQuantities) once per batch line. One line per call keeps each success or failure separate.

```graphql
mutation SetStock($input: InventorySetQuantitiesInput!, $key: String!) {
  inventorySetQuantities(input: $input) @idempotent(key: $key) {
    inventoryAdjustmentGroup { id }
    userErrors { code field message }
  }
}
```

```json
{
  "key": "<stock_batch_lines.idempotency_key>",
  "input": {
    "name": "available",
    "reason": "correction",
    "quantities": [{
      "inventoryItemId": "gid://shopify/InventoryItem/1",
      "locationId": "gid://shopify/Location/1",
      "quantity": 20,
      "changeFromQuantity": 12
    }]
  }
}
```

- `changeFromQuantity` is the number the user saw. If Shopify holds a different number, it returns `CHANGE_FROM_QUANTITY_STALE` and changes nothing.
- Never send `null` for `changeFromQuantity`, because that turns the check off.
- After a timeout, retry with the **same** key. Create a new key only when the user makes a new decision.

### Webhooks

Subscribe to `inventory_levels/update`, `products/create`, `products/update` and `products/delete`.

1. Read the raw body and check `X-Shopify-Hmac-Sha256` against the app’s client secret. Return 401 if it does not match.
2. In one database transaction, insert `X-Shopify-Webhook-Id` into `webhook_receipts` and apply the change. If the ID already exists, return 200 and stop.
3. For stock, update the row only if the payload’s `updated_at` is newer than `shopify_updated_at`. Shopify [does not guarantee order](https://shopify.dev/docs/apps/build/webhooks/best-practices).
4. For products, fetch the current product from the API instead of trusting an older payload.
5. Reply well inside Shopify’s [five-second limit](https://shopify.dev/docs/apps/build/webhooks/subscribe/https).

### Daily reconciliation

Webhooks can be missed, so a daily job re-reads all stock levels and corrects differences. Log each correction as an activity event. Managers can also start it from the Settings page.

### Planned API change

Shopify has [deprecated reading stock through `InventoryLevel`](https://shopify.dev/docs/apps/build/orders-fulfillment/inventory-management-apps). Its replacement, `InventoryLocationItem`, needs version 2027-01 or later. Use `InventoryLevel` on 2026-10, then change the one file that reads stock when you upgrade.

## 5. Version 1: stock grid and safe sync

**Goal:** a staff member can change many stock quantities quickly, and never silently overwrite a newer number in Shopify.

### 5.1 Stock grid

- One row per variant for the selected location. Columns: SKU, product, variant, available, last synced, status.
- The server sorts, searches and filters. The grid loads 200 rows at a time with a cursor and keeps loading as the user scrolls.
- Only visible rows, plus a small buffer, are in the page.
- The SKU column stays frozen. Columns can be resized, and widths are remembered in the browser.
- Filters: search by SKU or product, at or below a chosen quantity, and edited rows only.

### 5.2 Inline editing

- Enter or double-click starts an edit. Enter saves the cell and moves down, Tab moves right, Escape cancels.
- Accept whole numbers from 0 to 1,000,000. Show the error in the cell.
- Pasting a column from a spreadsheet fills the cells below.
- On the first edit of a cell, store the number the user saw as `from_quantity`.
- Edits stay in the browser until review. Warn before leaving the page with unsaved edits.
- The grid checks for changes every 15 seconds. It never replaces an edited cell. It shows “Changed in Shopify” instead.

### 5.3 Review and save

1. “Review changes” opens a list with old value, new value and difference for every edit.
2. The user can remove a line and add a note, such as “Monthly count”.
3. Save creates one batch of up to 200 lines, using a `client_request_id` so a double click creates only one batch.
4. The page then processes the batch 20 lines at a time and shows progress.
5. If the browser closes, the batch stays saved and can be resumed from its page.

### 5.4 Line statuses

| Status | Meaning | What happens next |
| --- | --- | --- |
| `pending` | Saved, not sent | Sent in the next group |
| `sending` | Claimed by one request | After 2 minutes without a result, it can be claimed again with the same key |
| `applied` | Shopify accepted it | Update the local stock level |
| `conflict` | Shopify holds a different number | The user decides |
| `failed` | Another error | Show the reason and a Retry button |
| `resolved` | A conflict was handled | Nothing |

Claim lines with `FOR UPDATE SKIP LOCKED`, so two open tabs cannot send the same line. Never hold a database transaction open during a Shopify call.

### 5.5 Resolving a conflict

Show three numbers: what the user saw, what they want, and what Shopify says now. The user picks one:

- **Keep Shopify’s number:** mark the line `resolved`.
- **Use my number:** create a new line in a new batch, with Shopify’s latest number as `from_quantity` and a new key.
- **Enter another number:** same as above, with the new value.

### 5.6 Activity feed

Record imports, saved batches, applied lines, conflicts, resolutions and reconciliation fixes. Each entry shows who, what, when, and the old and new values. Changes from Shopify show “Shopify” as the actor. Filter by person, SKU and type.

### 5.7 Acceptance tests

- [ ] A 10,000-row test dataset scrolls smoothly, with fewer than 60 rows in the page at any time.
- [ ] Changing stock in Shopify while the same cell is being edited gives a conflict. Shopify’s number is unchanged.
- [ ] Sending the same save request 10 times at once creates one batch and one Shopify change per line.
- [ ] The same webhook delivered twice is applied once.
- [ ] An older webhook arriving late does not replace a newer number.
- [ ] A webhook with a wrong signature returns 401 and changes nothing.
- [ ] Closing the browser during a save, then resuming, finishes the batch without a repeated change.

## 6. Version 2: reorder calculator and purchase costs

**Goal:** show what to reorder, how many, and what it will cost, with every step of the calculation visible.

### 6.1 Sales history

- A daily job reads orders from the last 28 days and rebuilds `daily_sales` for that window. The `read_orders` scope [covers the last 60 days](https://shopify.dev/docs/api/usage/access-scopes).
- Count units left after refunds and skip cancelled orders. Group by the store’s time zone.
- Request only order dates and line items. Never request customer names, emails or addresses.

### 6.2 Reorder formula

Stock is added up across all active locations. Keep full precision and round only where the formula says so.

```text
daily_sales    = units_sold_28_days / 28
reorder_point  = ceil(daily_sales * lead_time_days + safety_stock)
target_stock   = ceil(daily_sales * (lead_time_days + cover_days) + safety_stock)
stock_position = available + on_order

if stock_position > reorder_point: suggest 0

needed    = max(0, target_stock - stock_position)
if needed = 0: suggest 0
cartons   = ceil(max(needed, minimum_order) / carton_size)
suggested = cartons * carton_size
```

`on_order` is the quantity on purchase orders that are approved, sent or accepted but not received. It stays 0 until Version 3.

### 6.3 Test cases for the formula

All rows use a 14-day lead time and 30 days of cover.

| Sold in 28 days | Safety | Position | Carton | Minimum | Reorder point | Target | Suggested |
| --: | --: | --: | --: | --: | --: | --: | --: |
| 84 | 10 | 30 | 24 | 100 | 52 | 142 | 120 |
| 84 | 10 | 52 | 24 | 100 | 52 | 142 | 120 |
| 84 | 10 | 53 | 24 | 100 | 52 | 142 | 0 |
| 10 | 0 | 3 | 12 | 50 | 5 | 16 | 60 |
| 0 | 10 | 5 | 6 | 0 | 10 | 10 | 6 |
| 84 | 10 | -4 | 24 | 100 | 52 | 142 | 168 |

If a supplier, lead time or carton size is missing, show “Setup needed” instead of a guess.

### 6.4 Reorder page

- A second data grid shows the inputs, the suggestion and the preferred supplier.
- “Why this number?” opens the full calculation with the real values.
- Staff can change the suggested quantity. Keep both the suggestion and the final number.
- Selecting rows and choosing “Create orders” makes one draft purchase order per supplier.

### 6.5 Cost and currency rules

1. Each order uses its supplier’s currency: USD, GBP or THB.
2. Line total = quantity × unit cost.
3. Freight is shared by line value. Round each share down, then give the leftover cents to the largest remainders, so shares always add up to the freight total.
4. Duty is calculated per line on the line total and rounded half up to 2 decimals.
5. Order total = line totals + freight + duty.
6. Convert only the final total for display, and round half up to 2 decimals.
7. A manager enters exchange rates. Submitting an order saves the rates on it, so later changes never alter old orders.

**Worked example, with test rates that are not real market rates:**

| Step | Result |
| --- | --: |
| 120 units × USD 4.35 | USD 522.00 |
| Freight | USD 60.00 |
| Duty at 5% of 522.00 | USD 26.10 |
| Order total | USD 608.10 |
| In THB at 35.1234 | THB 21,358.54 |
| In GBP at 0.7512 | GBP 456.80 |

**Freight test:** USD 10.00 across three equal lines gives 3.34, 3.33 and 3.33.

### 6.6 Acceptance tests

- [ ] Every row in the formula table passes as a unit test.
- [ ] The worked example and freight test match to the cent.
- [ ] For random inputs, freight shares always add up to the freight total.
- [ ] Running the sales job twice gives the same totals.
- [ ] Changing an exchange rate does not change a submitted order.

## 7. Version 3: approvals, supplier link and theme label

**Goal:** take a purchase order from draft to supplier reply, and show low stock to shoppers.

### 7.1 Purchase order statuses

| From | Action | To | Who |
| --- | --- | --- | --- |
| `draft` | Submit | `submitted` | Staff or manager |
| `submitted` | Approve | `approved` | A manager who did not create it |
| `submitted` | Reject, with a reason | `draft` | A manager who did not create it |
| `approved` | Create supplier link | `sent` | Manager |
| `sent` | Accept | `accepted` | Supplier |
| `sent` | Decline, with a reason | `declined` | Supplier |
| `accepted` | Mark received | `received` | Staff or manager |
| `draft`, `submitted`, `approved`, `sent` | Cancel | `cancelled` | Manager |

- Refuse any other change with a 409 response.
- Only a draft can be edited. Each change must send the order’s `version`, so two people cannot overwrite each other.
- Marking an order received closes it. Staff then enter the counted stock in the grid, which keeps one path for stock changes.

### 7.2 Expiring supplier link

- Create 32 random bytes, put them in the link, and store only their SHA-256 hash.
- A link lasts 7 days. While an order is sent, a manager can create a new link. This cancels the old one and keeps the status. A manager can cancel it at any time, and so does cancelling the order.
- The page shows one order: items, quantities, costs and dates. It shows no stock levels, sales or other orders.
- Opening the link never changes anything, because email scanners open links too. Accept and Decline need a button press.
- A supplier can reply once. Later visits show the reply.
- Expired, cancelled and unknown links show the same message. Limit repeated requests by IP address.
- Keep the page out of search engines, set `Referrer-Policy: no-referrer`, and never log the token.
- The manager copies the link and sends it. StockDesk does not send emails.

### 7.3 Notifications

| Event | Who is told |
| --- | --- |
| Order submitted | All managers except the creator |
| Order approved or rejected | The creator |
| Supplier accepted or declined | The creator and the approving manager |
| Batch finished with conflicts | The person who saved it |

Show an unread count in the header. Check for new items every 30 seconds.

### 7.4 “Low stock” theme label

Add a snippet to a copy of the store’s theme and render it beside the product price.

```liquid
{% liquid
  assign threshold = settings.low_stock_threshold | default: 5
  assign show_label = false
  if variant.inventory_management and variant.inventory_policy == 'deny'
    if variant.inventory_quantity > 0 and variant.inventory_quantity <= threshold
      assign show_label = true
    endif
  endif
%}
{% if show_label %}
  <p class="low-stock">{{ 'products.low_stock' | t: count: variant.inventory_quantity }}</p>
{% endif %}
```

- Pass `variant` in from the product section: `{% render 'low-stock', variant: product.selected_or_first_available_variant %}`.
- Add the threshold to `settings_schema.json` and the text to the theme’s language file.
- The first check matters. For untracked variants, `inventory_quantity` [returns items sold, not stock](https://shopify.dev/docs/api/liquid/objects/variant).
- The label must update when a shopper picks another size or colour. Place it inside the part of the page that the theme refreshes.

### 7.5 Acceptance tests

- [ ] A manager cannot approve their own order, even by calling the API directly.
- [ ] Two managers approving at the same moment create one approval.
- [ ] An expired, cancelled or changed link shows no order details.
- [ ] Opening the link 10 times does not accept the order.
- [ ] Accepting twice records one reply.
- [ ] The label is correct for tracked, untracked, sold-out and oversellable variants, and after changing variant.

## 8. API routes

All routes need a signed-in user unless the table says otherwise.

| Version | Method and path | Purpose |
| --- | --- | --- |
| 1 | `GET /api/stock` | Grid rows. Query: location, search, filter, sort, cursor |
| 1 | `GET /api/stock/changes?since=` | Stock changed since a time |
| 1 | `POST /api/stock-batches` | Save a reviewed batch |
| 1 | `GET /api/stock-batches/:id` | Batch progress and lines |
| 1 | `POST /api/stock-batches/:id/process` | Send the next 20 lines |
| 1 | `POST /api/stock-batch-lines/:id/resolve` | Handle a conflict |
| 1 | `POST /api/stock-batch-lines/:id/retry` | Retry a failed line |
| 1 | `GET /api/activity` | Activity feed |
| 1 | `POST /api/sync/import` | Start an import. Manager only |
| 1 | `POST /api/sync/reconcile` | Start a reconciliation. Manager only |
| 1 | `POST /api/webhooks/shopify` | Shopify webhooks. Signature check, no session |
| 1 | `GET /api/cron/reconcile` | Daily job. Cron secret, no session |
| 1 | `GET /api/health` | Database check. Public, no details |
| 2 | `GET /api/cron/sales` | Daily sales job. Cron secret, no session |
| 2 | `GET /api/reorder` | Suggestions with calculation steps |
| 2 | `GET, POST, PATCH /api/suppliers` | Suppliers and their items |
| 2 | `PATCH /api/reorder-settings/:variantId` | Safety stock and cover days |
| 2 | `GET, POST /api/fx-rates` | Exchange rates |
| 2 | `GET, POST /api/purchase-orders` | List, or create drafts from suggestions |
| 2 | `GET, PATCH /api/purchase-orders/:id` | View, or edit a draft |
| 2 | `POST /api/purchase-orders/:id/submit` | Submit and save the exchange rates |
| 3 | `POST /api/purchase-orders/:id/:action` | `approve`, `reject`, `receive` or `cancel` |
| 3 | `POST, DELETE /api/purchase-orders/:id/link` | Create or cancel the supplier link |
| 3 | `GET /api/supplier/:token` | View one order. Token only |
| 3 | `POST /api/supplier/:token/respond` | Accept or decline. Token only |
| 3 | `GET /api/notifications`, `POST /api/notifications/read` | List and mark as read |

### Error format

```json
{
  "error": {
    "code": "ORDER_VERSION_CHANGED",
    "message": "Someone else changed this order. Reload to see the latest version.",
    "fields": {}
  }
}
```

Use 400 for invalid input, 401 for no session, 403 for no permission, 404 for not found, 409 for a conflict and 429 for too many requests. Check the request’s origin on every route that changes data and uses a session.

## 9. Testing, deployment and monitoring

### Tests

| Level | Covers | Tool |
| --- | --- | --- |
| Unit | Reorder formula, money, freight shares, status changes, signature check | Vitest |
| Integration | Batches, line claiming, webhooks, permissions, supplier links | Vitest with a real PostgreSQL container and a fake Shopify client |
| End to end | Edit, review and save. Resolve a conflict. Approve an order and accept it as the supplier | Playwright with the fake Shopify client |
| Manual smoke test | One real stock change in each direction | Staging store |

### Test data

- **Shopify store:** about 200 variants in 2 locations, enough to show real syncing.
- **Grid performance:** 10,000 generated variants in a separate local database. Never send these to Shopify, and state in the README that they are generated.
- **Demo accounts:** one staff and one manager. A nightly job resets the demo data.

### CI/CD with GitHub Actions

1. On each pull request: lint, type check, unit tests, integration tests, build, then end-to-end tests.
2. Merging to `main` runs migrations and deploys to staging.
3. Production needs a manual approval, then runs migrations and deploys.
4. After each deployment, call `/api/health` and one signed-in page.

### Rollback

- Promote the previous Vercel deployment if the check fails.
- Migrations must work with both the old and the new code. Add columns first, and remove old ones in a later release.
- Turn on database backups and practise one restore. Write the steps in the README.

### Environments and secrets

Staging and production each have their own store, app, database and secrets.

```text
DATABASE_URL
BETTER_AUTH_SECRET
BETTER_AUTH_URL
SHOPIFY_STORE_DOMAIN
SHOPIFY_CLIENT_ID
SHOPIFY_CLIENT_SECRET
SHOPIFY_API_VERSION=2026-10
CRON_SECRET
SENTRY_DSN
```

Check them with Zod at startup. Commit `.env.example` with empty values only.

### Monitoring

- Send errors to Sentry, and write JSON logs with a request ID and batch ID.
- Never log tokens, secrets or full webhook bodies.
- Alert when a reconciliation fails, or when it fixes more than 20 rows, because that suggests webhooks are being missed.

## 10. Build order

Give Claude Code one step at a time. Review the code and get its tests passing before the next step.

### Version 1

- [ ] 1\. Project setup, environment check, sign-in, roles and CI
- [ ] 2\. Database schema and generated grid data
- [ ] 3\. Read-only stock grid with sorting, search, frozen column and resizing
- [ ] 4\. Shopify token and one real stock change, tested from a script
- [ ] 5\. Bulk import
- [ ] 6\. Inline editing and the review screen
- [ ] 7\. Batch saving, line statuses and retries
- [ ] 8\. Conflict screen
- [ ] 9\. Webhooks and daily reconciliation
- [ ] 10\. Activity feed, monitoring, demo accounts and README

### Version 2

- [ ] 11\. Reorder and money functions with all unit tests, before any screens
- [ ] 12\. Suppliers, settings and exchange rates
- [ ] 13\. Sales job
- [ ] 14\. Reorder page and draft purchase orders

### Version 3

- [ ] 15\. Order statuses and approvals
- [ ] 16\. Supplier link
- [ ] 17\. Notifications
- [ ] 18\. Liquid label

Step 4 comes early on purpose. It proves the Shopify setup works before you build screens on top of it.

### A version is done when

- All its acceptance tests pass in CI.
- It is live, and the demo login works.
- The README has screenshots, setup steps and a short note on the main design choices.
- You can explain every part without opening the code.

### Decisions to confirm

- **Theme:** which free Shopify theme to use for the Version 3 label.
- **Database host:** Neon is a good default, since you have used it before.
- **Name:** check that “StockDesk” is free to use before you buy a domain.

## Sources

Shopify pages, checked on 26 December 2026:

- [Client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant)
- [inventorySetQuantities](https://shopify.dev/docs/api/admin-graphql/latest/mutations/inventorySetQuantities)
- [Inventory management apps](https://shopify.dev/docs/apps/build/orders-fulfillment/inventory-management-apps)
- [Bulk queries](https://shopify.dev/docs/api/usage/bulk-operations/queries)
- [Webhooks over HTTPS](https://shopify.dev/docs/apps/build/webhooks/subscribe/https) and [webhook best practices](https://shopify.dev/docs/apps/build/webhooks/best-practices)
- [Access scopes](https://shopify.dev/docs/api/usage/access-scopes)
- [Liquid variant object](https://shopify.dev/docs/api/liquid/objects/variant)
