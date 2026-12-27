# Next.js

Version 16 differs from older examples. Read the matching guide in `node_modules/next/dist/docs/` before writing code.

## Server and client

- Server Components are the default. Put `"use client"` on the smallest interactive part.
- Pass client components only the fields they show, never a full database record.
- Mark auth, database and Shopify code with `import "server-only"`.
- Server Components call modules directly. They never fetch our own API routes.
- Only `NEXT_PUBLIC_` variables may reach the browser, and none may hold a secret.

## Data and caching

- `cacheComponents` is on. Wrap components that read request-time data in `<Suspense>` with a useful fallback.
- Never use `"use cache"` for stock levels, batches, sessions or anything specific to a user.
- Await `params`, `searchParams`, `cookies()` and `headers()`.
- Start independent requests together with `Promise.all`.

## Security

- Check the session and role on the server, next to the data access. `proxy.ts` may redirect signed-out visitors, but it is not the permission check.
- Every route that changes data and uses a session checks the request's origin.
- Validate every body, query and path parameter with Zod.
- Return errors in the format from spec section 8. Never return a stack trace or a raw database or Shopify error.

## Route handlers

A handler checks the session, validates input, calls one module function and returns the result. It has no business rules and no Prisma calls.

## Pages

- Add `loading.tsx`, `error.tsx` and `not-found.tsx` where they help the user.
- Use `next/link`, `next/image` and `next/font`.
- Set `metadata` for every page.
