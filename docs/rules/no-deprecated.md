# No deprecated code

Do not add a deprecated library, function, method, prop, option or API field. This also covers anything marked legacy or scheduled for removal.

## Before you use an API

1. Read the documentation for the **installed** version. Next.js docs are in `node_modules/next/dist/docs/`. For other packages, read the installed types and README, then the official site for that major version.
2. Look for `@deprecated` in the types.
3. Do not rely on memory for TanStack Table 9, Zod 4, Vitest 5, Prisma 7 or Next.js 16. Older examples are often wrong for them.
4. Before adding a package, run `npm view <package> deprecated`. Any output means do not use it.

## Banned

| Banned | Use |
| --- | --- |
| `middleware.ts` and an exported `middleware` | `proxy.ts` and `proxy` |
| `export const runtime = 'edge'` | Remove it. Cache Components allows no `runtime` export |
| `export const preferredRegion` | Remove it |
| `next/legacy/image` | `next/image` |
| `priority` on `next/image` | `preload`, or `loading="eager"` |
| `onLoadingComplete` on `next/image` | `onLoad` |
| `images.domains` | `images.remotePatterns` |
| `revalidateTag(tag)` | `revalidateTag(tag, 'max')`, or `updateTag(tag)` in a Server Action |
| `unstable_noStore` | `connection()` |
| `unstable_cacheLife`, `unstable_cacheTag` | `cacheLife`, `cacheTag` |
| `viewport`, `themeColor`, `colorScheme` in `metadata` | `export const viewport` |
| Synchronous `params`, `searchParams`, `cookies()`, `headers()` | `await` them |
| `useFormState` | `useActionState` |
| `forwardRef` in new components | `ref` as a normal prop |
| `<Context.Provider>` in new components | `<Context value={...}>` |
| `z.string().email()`, `.uuid()`, `.url()`, `.datetime()` | `z.email()`, `z.uuid()`, `z.url()`, `z.iso.datetime()` |
| Prisma generator `prisma-client-js` | `prisma-client` with an explicit `output` |
| Shopify `currentBulkOperation` | `bulkOperation(id:)` |
| Shopify `compareQuantity`, `ignoreCompareQuantity` | `changeFromQuantity` |
| Shopify `InventoryItem.variant` | `InventoryItem.variants` |
| Shopify REST Admin API | GraphQL Admin API |

Add a row whenever you find another one.

## Enforcement

- `@typescript-eslint/no-deprecated` is an error.
- `bun run deps:check` fails when a direct dependency is marked deprecated on npm. Deprecated transitive packages are listed as warnings.
- `bun run shopify:check` validates our GraphQL operations against the pinned schema and fails on deprecated fields. It needs store credentials.

## Exceptions

An exception needs the user's approval, one file and a removal trigger.

| What | Where | Why | Remove when |
| --- | --- | --- | --- |
| Shopify `InventoryLevel` reads | `src/modules/shopify/inventory-read.ts` | The replacement, `InventoryLocationItem`, needs API version 2027-01 | The app moves to 2027-01 |
