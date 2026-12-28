# Progress

Update this file at the end of each step. Record what was run and its result. Write "not run" for anything that was not.

## Version 1

| Step | Status | Evidence |
| --- | --- | --- |
| 1. Project setup, environment check, sign-in, roles, CI | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 66, integration 16, e2e 4 passed. Review findings fixed. Not run: the hidden prompt in `user:create` |
| 2. Database schema and generated grid data | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 84, integration 71, e2e 4 passed. Review finding fixed. CI on GitHub passed at `da1c0b6`. Not run: Neon, the seed against a remote host |
| 3. Read-only stock grid | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 164, integration 126, e2e 26 passed. Review findings fixed. At most 58 table rows in the page while scrolling 9,975 rows. Not run: a real screen reader, touch resizing, browsers other than Chromium |
| 4. Shopify token and one real stock change | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 291, integration 126, e2e 26 passed. shopify:token and shopify:check pass on the staging store. Real change approved by the user: `HARTEE-BLA-S` at Main warehouse 40 to 41 and back to 40, both applied, and all 396 stock rows matched the file afterwards. Review findings fixed. Not run: a live conflict, a live repeated key |
| 5. Bulk import | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 386, integration 171, e2e 44 passed. shopify:check has 0 problems. Real import from staging through the Settings page into a throwaway local database, before the review fixes: 200 variants, all 396 tracked stock rows match the file, about 9 seconds. The page was closed halfway and reopened in two tabs, and the import finished. A second import changed 0 rows. Review findings fixed. Not run: Neon, Vercel's time limit, 10,000 variants from a real store, a real screen reader |
| 6. Inline editing and review screen | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 434, integration 167, e2e 49 passed. Simplified at the user's request: the 15-second check loads the list again. Not reviewed yet, because the one review comes at the end of Version 1. Not run: a paste copied from a real spreadsheet program, touch, a real screen reader |
| 7. Batch saving, line statuses, retries | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 438, integration 188, e2e 52 passed. shopify:check has 0 problems. 10 simultaneous saves make one batch and one Shopify change per line, and a save continues after its browser was closed, both against the fake store. Removing the key rule or the late-result rule makes tests fail. Not reviewed yet, because the one review comes at the end of Version 1. Not run: a save to the real store |
| 8. Conflict screen | Done | 28 Dec 2026: lint, typecheck, build pass. Unit 439, integration 195, e2e 54 passed. All three choices tested against the fake store, and only one of 5 simultaneous choices wins. Fixed on the way: a save made seconds after a conflict reached Shopify but left the old number in the grid. Not reviewed yet. Not run: a conflict in the real store |
| 9. Webhooks and reconciliation | Done | 28 Dec 2026: lint, typecheck, deps:check, build pass. Unit 444, integration 219, e2e 54 passed. shopify:check has 0 problems. The product query was read from the real store. Removing the receipt, "only newer" or own-save rule makes tests fail. Not reviewed yet. Deployed at `b8ed34a`, CI passed, and the four webhooks are registered. Online, an unsigned webhook and a scheduled request without the secret get 401. The daily correction passed on GitHub. Not run: a real webhook |
| 10. Activity feed, README, first deployment | Done | 28 Dec 2026: lint, typecheck, deps:check, build pass. Unit 456, integration 230, e2e 55 passed. Version 1 was reviewed, and the findings are listed under Carry forward. The stock grid has pages now, at the user's request. The first deployment was made earlier, at `fc0e837`. Not run: a database restore, a real screen reader |

## Version 2

| Step | Status | Evidence |
| --- | --- | --- |
| 11. Reorder and money functions | Done | 28 Dec 2026: lint passes, and all 570 unit tests, 101 of them for these functions: every row of the formula table, the worked example, the freight example and random inputs. Dividing before multiplying makes a test fail. Not run at this commit: integration, e2e and build, because nothing uses the functions yet |
| 12. Suppliers, settings, exchange rates | Done | 28 Dec 2026, at `3f3edf7` in a separate checkout: lint, typecheck, deps:check, build pass. Unit 628, integration 320, e2e 61 passed. Removing the variant or supplier lock makes a test fail. Screens checked by the frontend agent in Chromium, light and dark, at 1280 and 360 px. Not reviewed yet, because the one review comes at the end of Version 2. Not run: Neon, a real screen reader, touch |
| 13. Sales job | Done | The same run as step 12. shopify:check has 0 problems. Running the job twice gives the same totals, and a failure keeps the earlier figures. Not reviewed yet. Not run: a real order, because the store has none, and the nightly schedule |
| 14. Reorder page and draft purchase orders | Done | 28 Dec 2026, at `e3039bd` in a separate checkout: lint, typecheck, deps:check, build pass. Unit 653, integration 339, e2e 65 passed. The worked example of spec 6.5 matches to the cent through the API, and a later rate does not change a submitted order. Removing the version condition or the request lock makes tests fail. Version 2 was reviewed: approved, no must-fix findings, see Carry forward. Not run: Neon, a real screen reader, touch, browsers other than Chromium |

## Version 3

| Step | Status | Evidence |
| --- | --- | --- |
| 15. Order statuses and approvals | Done | 28 Dec 2026, at `7b645b3` in a separate checkout: lint and typecheck pass. Unit 737, integration 401 passed. The migration was also run on a throwaway database with Version 2 rows: it applied, and those rows did not change. Version 3 was reviewed: approved, no must-fix findings, see Carry forward. Not run at this commit: build and e2e, which ran on the final code, see step 17. Not run: Neon |
| 16. Supplier link | Done | 28 Dec 2026, at `446c734` in a separate checkout: lint and typecheck pass. Unit 742, integration 421 passed. Not run at this commit: build and e2e, as for step 15. Not run: the limit by IP address on Vercel, a real supplier |
| 17. Notifications | Done | 28 Dec 2026, at `c588965` in a separate checkout: lint and typecheck pass. Unit 744, integration 433 passed. On the same code in the main folder: deps:check, build pass, e2e 72 passed. "Mark all as read" also marks the ones that are not listed. The order, supplier, notification and activity screens were checked by eye in Chromium, light only, at 1280 and 375 px. Not run: a real screen reader, touch, browsers other than Chromium |
| 18. Liquid label | Done, not tried in a store | 28 Dec 2026, at `c19a5de`: with stand-ins on this computer, 13 LiquidJS cases and 11 variant changes in Chromium passed, and theme check gives 0 errors. These checks are not in the repository. Not run: a real theme |

## Waiting for the user

- Change one stock number in the Shopify admin and check that it appears in StockDesk.
- Make a few test orders in the store, and check the day after that their units appear on the Reorder page. On 28 Dec 2026 the sales job passed on the live app, once from GitHub and once by a direct request. Both read 0 orders, because the store has none.
- Install the low stock label on a copy of the theme and go through the checklist in [theme/README.md](../theme/README.md). Also confirm that the store uses Dawn.

## Carry forward

- Stock page layout, asked for by the user, 28 Dec 2026: the grid fills the page, a 1024 px laptop shows every column, and a phone keeps the SKU and the quantity in view together. Lint, typecheck, deps:check, build pass. Unit 744, e2e 74 passed. Checked by eye in Chromium at 320 to 1600 px. Not run: integration, because only screens changed, a real phone, other browsers.
- Version 2 review, 28 Dec 2026: 3 should-fix findings. Closing a form while it saves hid the result, two guards covered values the app cannot reach, and this file was behind. Fixed at `93f07ea`.
- Open orders warning, asked for by the user, at `a49b11f`. That commit was checked in a separate checkout: lint, typecheck, deps:check, build pass. Unit 654, integration 340, e2e 67 passed. The warning shows what was true when the page loaded.
- Version 3 review, 28 Dec 2026: 2 should-fix findings, both fixed before the commits. A manager could not cancel a link after the supplier had answered, so a link sent to the wrong person stayed open until its 7 days were over. Code that nothing used any more is gone.
- After the first order events exist, do not go back to the Version 2 code: its activity page does not know the new event types. Not tested.
- An order made before the first sales update later shows "0 sold" in its stored calculation, although the sales were unknown. Accepted.
- 28 Dec 2026: the daily correction passed on GitHub (run 5), started by hand, against the live app. Earlier runs failed on missing secrets, a wrong `APP_URL` and a `CRON_SECRET` that the live app refused. Not run yet: the nightly schedule.
- The e2e server runs a fake store on port 3101 that a test can change, see `tests/e2e/store-commands.ts`.
- The live address is `https://store-desk-staging.vercel.app`.
- Step 9: check with a real change that the `updated_at` of a stock webhook is newer than the stored time. If it lags, the log says "A stock webhook was older than the stored number, or unknown" and only the daily correction fixes the number.
- Version 1 review, 28 Dec 2026: 8 findings, 6 fixed. Accepted: the dropped webhook of a new product, see decisions.md. Not fixed, because it was only suspected: if a read right after a stale answer still returns the old number, the grid can show it until the next correction.
- Every write to variants, locations or stock levels sets `synced_at`, and never to an earlier time. `now()` is the start of the transaction, so use `clock_timestamp()` or keep the later value. Otherwise an import could remove a valid row.
- Steps 5 and 9: a stock level's `updatedAt` can lag behind its number. Just after the first real write, Shopify returned the new number with a time 55 minutes old; after the second write the times matched. Do not treat an older `updatedAt` from a read as proof that its number is old. Store the newer of the write time and the read time.
- Next.js prints raw page errors to stderr next to our redacted log line. Accepted, because only the project owner can read the Vercel logs and Sentry was left out.
- 27 Dec 2026: the user asked for a simpler project. See decisions.md. The 10,000-row dataset, second environment, demo reset and Sentry are gone.
- 28 Dec 2026: first deployment at `fc0e837`, with all migrations on Neon. CI passed. Health, the sign-in page, a refused sign-in and a refused stock request answer as expected. The user signed in and imported the catalogue there. Not run online yet: a save.
- 27 Dec 2026: store connected. Token, scopes, API 2026-10 and a bulk query work. Both sample CSV files imported, and all 396 stock rows match the file.
