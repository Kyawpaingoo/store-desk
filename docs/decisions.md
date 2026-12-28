# Decisions

Agreed on 27 December 2026, and simplified the same day. Where this file and [project-spec.md](project-spec.md) differ, this file wins.

## Choices

| Topic | Decision |
| --- | --- |
| ORM | Prisma replaces Drizzle. `prisma`, `@prisma/client` and `@prisma/adapter-pg` are pinned to 7.10.1, because Better Auth's adapter supports Prisma 5 to 7. Move to 8 once it supports it |
| Scheduled jobs | GitHub Actions schedules. Vercel describes Cron Jobs as a legacy feature |
| `InventoryLevel` reads | One listed exception to the deprecation ban, in one file, until the upgrade to API version 2027-01 |
| Accounts | Created by a script. Public sign-up is disabled |
| Size | Built for the store's 200 or so variants. No 10,000-row dataset or speed targets for one |
| Environments | One online: one Shopify store, one Neon database, one Vercel project. Local work uses Docker |
| Left out | Demo reset and Sentry. Vercel's logs are enough to start with |
| Demo account | One public staff account on the live app, with its password in the README. Asked for by the user on 28 December 2026. Remove it before the app is ever connected to a store with real sales |
| Way of working | Built directly, with tests for the parts that can lose or overwrite stock. One review at the end of each version |
| UI | shadcn/ui and Tailwind 4, light and dark |
| Client data | TanStack Query for client loading and polling |
| Repo | Public GitHub repo, branch `main` |
| Hosting | Vercel Hobby and Neon Free |
| Name | "StockDesk" in the app. The folder and package stay `storedesk` |
| TypeScript | 5.9, until the lint and Next.js tooling supports 7 |

## Behaviour the spec left open

- **More than 200 edits:** one save holds the first 200. The others stay on the review page for the next save.
- **Finding a save again:** the Saves page lists the newest 50. Opening an unfinished one continues it, if the user may.
- **Resolving a conflict:** the new number is sent at once, compared with the Shopify number that was on screen. If that changed again, the new save has a conflict of its own.
- **Failed lines:** Retry on each line, and one button for all of them. A failed line never retries by itself.
- **Resume, retry and resolve:** the batch creator or any manager. Every signed-in user can view a batch.
- **Untracked variants:** shown with the status "Not tracked". They cannot be edited, and the server refuses them too.
- **No stock level at a location:** the variant is still listed, labelled "Not stocked here", and sorts last. It cannot be edited, because there is no number to compare with.
- **Untracked or unstocked numbers:** they mean nothing, so the quantity filter never matches them and sorting by Available puts them last in both directions.
- **Insert-only tables:** nothing deletes from them.
- **Daily correction:** a normal import without a user, at 02:07 Asia/Bangkok. There is no separate `POST /api/sync/reconcile`, because the import button in Settings does the same. Every import records an event for each number it corrects.
- **Alerts:** the workflow fails when an import fails, when more than 20 numbers were wrong, or when webhooks were missing. GitHub then sends an email.
- **Stock pages:** the browser loads the whole list and shows 50 rows at a time, so a paste can go on to the next page. The page number is in the address. This replaced endless scrolling on 28 December 2026.
- **Activity feed:** a page rendered on the server, 50 events at a time. There is no `GET /api/activity`, because nothing in the browser needs it.
- **15-second check:** the grid loads its list again. There is no `GET /api/stock/changes`.
- **Edits:** kept in the browser tab until saved. An edit keeps the number the user first saw, also when the cell is edited again.
- **Pasting:** one column only. A refused value stays with its own row, and the grid lists what was not filled.

### Version 2 choices

Made on 28 December 2026 while building, so the user has not confirmed them one by one.

- **Sales window:** the 28 complete days before today, in the store's time zone. The job replaces the whole `daily_sales` table in one transaction, so its sum is always the 28-day figure. Orders are read with normal paged queries, because the store is small. A run is a `sync_runs` row of type `sales`.
- **Test orders count as sales:** a development store cannot take real payments, so all its checkout orders are test orders. Skip them if the app ever runs on a store with real sales.
- **`read_orders` is optional:** only the sales job needs it. Without it, stock and purchasing keep working and the job says what is missing.
- **Missing settings:** a variant without its own row uses a safety stock of 0 and 30 days of cover. A missing preferred supplier, lead time or carton size shows "Setup needed", so `lead_time_days` and `carton_size` can be empty.
- **Untracked and deleted variants:** not on the reorder page.
- **Activity feed:** supplier, setting, rate and sales changes are not recorded, because spec 5.6 does not list them.
- **Supplier currency:** locked while the supplier has items. Accepted: a manager who has the item form open while another one changes the currency of a supplier without items saves the cost in the new currency.
- **Creating orders:** one request holds one `client_request_id`. With the supplier it is unique, so a double click creates each order once.
- **Open orders:** a draft or submitted order does not count as "on order", as the spec says. The reorder page warns when an item is already on one, and so does "Create orders". It stays a warning. Asked for by the user on 28 December 2026.
- **Unit cost and suggestion:** copied to the order line when the draft is made. Later supplier changes do not alter an order.
- **Exchange rates:** a rate works in the direction it was entered and is never inverted. The newest `effective_at` that is not in the future counts. A missing rate shows "No rate" and does not stop an order from being submitted.
- **Order statuses:** the database type holds all of the Version 3 statuses from the start. Version 2 uses `draft` and `submitted`.
- **`GET` routes:** left out where a server-rendered page reads the module directly and nothing in the browser needs them.

### Version 3 choices

- **Theme:** the label is written for Dawn, Shopify's free reference theme. It is delivered as files with install steps. Nothing is installed in the store without the user's go-ahead.
- **Label condition:** the snippet also checks `variant.available`, so it never appears beside Dawn's "Sold out" badge.
- **Supplier link:** the token comes after a `#`, as in `/supplier#token`, and the page sends it in a request body. The browser never sends that part of an address to a server, so Vercel's request logs cannot hold it. This replaces `/api/supplier/:token` in the spec with `POST /api/supplier/order` and `POST /api/supplier/respond`.
- **Exchange rates page:** at `/suppliers/exchange-rates`.
- **Resubmitting:** a rejected order returns to `draft` with its rates cleared. The next submit saves new ones.

## Spec adjustments

### Jobs run in short chunks

Vercel Hobby functions stop at 300 seconds. Imports run as start, poll and process chunks. The daily stock correction is an import too, started by the schedule. `sync_runs` gets extra columns for the bulk operation ID, the position reached and a heartbeat. The Settings page or the GitHub workflow asks for the next chunk. Another request can take over a run whose heartbeat has gone stale.

### Scheduled routes

`/api/cron/reconcile` and `/api/cron/sales` use `POST`, because they change data. Both need `Authorization: Bearer <CRON_SECRET>`.

GitHub schedules run only from the default branch, can start late, and may be switched off in public repos after 60 days without activity. State this in the README.

### Retry keys

| Situation | Key |
| --- | --- |
| Timeout, network error, 5xx, or a claim that expired | Same key |
| Shopify judged this line and rejected it, then the user presses Retry | New key |
| The attempt never ran, for example access was refused | Same key if an earlier result was unknown. Otherwise either is safe |
| The user resolves a conflict | New line, new batch, new key |

Shopify returns the original result for a repeated key, so retrying a definite rejection with the same key could return the same rejection.

Shopify keeps a key for 24 hours. If a line with an unknown result is older than that, read the current number and apply the lost response rule below. It is never sent again by itself, because even the old number does not prove that the change was not made.

### Lost responses

If a line is sent again after an unknown result and Shopify reports a stale number, read the current number. If it already equals `to_quantity`, mark the line `applied`. Otherwise mark it `conflict`.

### Webhooks

- A product webhook updates products and adds missing stock rows. It never replaces a stock number, because a read just after a change can still return the old one.
- The time in a webhook has whole seconds. When it falls in the same second as the stored time and the number differs, the current number is read from Shopify.
- Accepted: a stock webhook that arrives while its new product is still being saved is dropped. The daily correction fixes the number.
- A webhook caused by our own save is not recorded as a change by "Shopify".
- Shopify removes subscriptions created through the API after 8 failed deliveries in a row. The daily correction checks that they still exist and creates any that are missing.

### Text sorting

SKU and titles use the `en-x-icu` collation. Neon's default puts every capital letter before the small ones.

## Open

- Whether Dawn is the right theme for the Version 3 label.
- Whether the name "StockDesk" is free to use.
