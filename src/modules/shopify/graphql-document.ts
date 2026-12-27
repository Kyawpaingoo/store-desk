declare const tagged: unique symbol;

/** Only the `graphql` tag makes one, so every operation sent can be found and checked. */
export type GraphqlDocument = string & { readonly [tagged]: true };

// `bun run shopify:check` finds operations by this tag. It takes no interpolated values,
// because the check could not read them.
export function graphql(strings: TemplateStringsArray) {
  return String.raw(strings) as GraphqlDocument;
}
