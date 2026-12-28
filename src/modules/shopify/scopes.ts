export const REQUIRED_SCOPES = [
  "read_products",
  "read_inventory",
  "write_inventory",
  "read_locations",
];

/** Only the sales history needs it, so everything else works without it. */
export const ORDERS_SCOPE = "read_orders";

export function findMissingScopes(granted: string[]) {
  return REQUIRED_SCOPES.filter(
    (scope) =>
      !granted.includes(scope) &&
      // Shopify can leave out a read scope when the matching write scope includes it.
      !granted.includes(scope.replace(/^read_/, "write_")),
  );
}
