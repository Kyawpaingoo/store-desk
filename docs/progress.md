# Progress

Update this file at the end of each step. Record what was run and its result. Write "not run" for anything that was not.

## Version 1

| Step | Status | Evidence |
| --- | --- | --- |
| 1. Project setup, environment check, sign-in, roles, CI | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 66, integration 16, e2e 4 passed. Review findings fixed. Not run: CI on GitHub, the hidden prompt in `user:create` |
| 2. Database schema and generated grid data | Done | 27 Dec 2026: lint, typecheck, deps:check, build pass. Unit 84, integration 71, e2e 4 passed. Review finding fixed. Not run: Neon, CI on GitHub, the seed against a remote host |
| 3. Read-only stock grid | Not started | |
| 4. Shopify token and one real stock change | Not started | |
| 5. Bulk import | Not started | |
| 6. Inline editing and review screen | Not started | |
| 7. Batch saving, line statuses, retries | Not started | |
| 8. Conflict screen | Not started | |
| 9. Webhooks and reconciliation | Not started | |
| 10. Activity feed, monitoring, demo accounts, README | Not started | |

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

- [Shopify setup](guides/shopify-setup.md) stages 1 to 7, for the real-store check in step 4.
- [Hosting setup](guides/hosting-setup.md), before the first deployment.

## Carry forward

- Step 5: store a missing SKU as an empty string. Run `VACUUM (ANALYZE)` after the import, outside a transaction. Use `jsonb_to_recordset` for bulk writes, because a large `createMany` was very slow.
- Step 7: use the database's `now()` for claim expiry. Save a result only while the line is still `sending` with the same `attempts`. Lock the batch row, or use a separate statement, before marking a batch completed. Check the 200-line limit and untracked variants in the module. Test every line transition.
- Step 8: resolve with a conditional update on `status = 'conflict'`, so two choices cannot both win. Check that the replacement line has the same variant and location.
- Step 10: the demo reset must check `DEMO_MODE` itself, because the database trigger cannot. It needs its own seed script.
- Step 10: Next.js prints raw page errors to stderr next to our redacted log line. Check this when monitoring is added.
- Version 3: add the supplier page to the public paths in `src/proxy.ts`.
- The sample CSV files parse correctly but have not been imported into a real store yet.
