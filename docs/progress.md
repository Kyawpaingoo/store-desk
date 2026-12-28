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
| 9. Webhooks and reconciliation | Not started | |
| 10. Activity feed, README, first deployment | Not started | |

## Version 2

| Step | Status | Evidence |
| --- | --- | --- |
| 11. Reorder and money functions | Not started | |
| 12. Suppliers, settings, exchange rates | Not started | |
| 13. Sales job | Not started | |
| 14. Reorder page and draft purchase orders | Not started | |

## Version 3

| Step | Status | Evidence |
| --- | --- | --- |
| 15. Order statuses and approvals | Not started | |
| 16. Supplier link | Not started | |
| 17. Notifications | Not started | |
| 18. Liquid label | Not started | |

## Waiting for the user

Nothing now.

## Carry forward

- Step 9: `CRON_SECRET` is optional until then. The scheduled routes must refuse every request while it is not set.
- The e2e server runs a fake store on port 3101 that a test can change, see `tests/e2e/store-commands.ts`.
- Step 9: a save stores its send time or Shopify's time, whichever is later, as `shopify_updated_at` (`appliedAt` in `batch-process.ts`). The webhook of that save arrives with a later time but the same number, so record an event only when the number differs.
- Step 9: the time of the daily correction is not decided. 02:00 Asia/Bangkok was suggested. GitHub schedules use UTC.
- Step 9: the user asked for the webhooks to be registered. The live address is `https://store-desk-staging.vercel.app`. Register them after the webhook route is deployed, with the script named in stage 8 of the Shopify guide.
- Step 9: every write to variants, locations or stock levels sets `synced_at`, and never to an earlier time. `now()` is the start of the transaction, so use `clock_timestamp()` or keep the later value. Otherwise an import could remove a valid row.
- Step 9: the daily correction starts the same import, so the one-run-per-type index already keeps the two apart.
- Steps 5 and 9: a stock level's `updatedAt` can lag behind its number. Just after the first real write, Shopify returned the new number with a time 55 minutes old; after the second write the times matched. Do not treat an older `updatedAt` from a read as proof that its number is old. Store the newer of the write time and the read time.
- Step 10: Next.js prints raw page errors to stderr next to our redacted log line. Check this when monitoring is added.
- Version 3: add the supplier page to the public paths in `src/proxy.ts`.
- 27 Dec 2026: the user asked for a simpler project. See decisions.md. The 10,000-row dataset, second environment, demo reset and Sentry are gone.
- 28 Dec 2026: first deployment at `fc0e837`, with all migrations on Neon. CI passed. Health, the sign-in page, a refused sign-in and a refused stock request answer as expected. The user signed in and imported the catalogue there. Not run online yet: a save.
- 27 Dec 2026: store connected. Token, scopes, API 2026-10 and a bulk query work. Both sample CSV files imported, and all 396 stock rows match the file. No webhooks registered.
