export const REQUIRED_SCOPES = [
  "read_products",
  "read_inventory",
  "write_inventory",
  "read_locations",
];

export function findMissingScopes(granted: string[]) {
  return REQUIRED_SCOPES.filter(
    (scope) =>
      !granted.includes(scope) &&
      // Shopify can leave out a read scope when the matching write scope includes it.
      !granted.includes(scope.replace(/^read_/, "write_")),
  );
}
