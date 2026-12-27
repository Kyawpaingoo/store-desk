import type {
  ImportedLevel,
  ImportedVariant,
  ShopifyClient,
} from "@/modules/shopify/shopify-client";

const FIRST_WAIT_MS = 1000;
const MAX_WAIT_MS = 10_000;
const MAX_POLLS = 180;

export interface ImportCheckDeps {
  client: Pick<
    ShopifyClient,
    "listLocations" | "startImport" | "readImportStatus" | "readImportChunk"
  >;
  runId: string;
  wait(ms: number): Promise<unknown>;
  print(line: string): void;
}

export async function runImportCheck({
  client,
  runId,
  wait,
  print,
}: ImportCheckDeps): Promise<void> {
  const locations = await client.listLocations();

  const start = await client.startImport(runId);
  if (start.status === "access_denied") throw new Error(start.message);
  if (start.status !== "started") {
    throw new Error(`The bulk query did not start: ${JSON.stringify(start)}`);
  }
  const { operationId } = start;

  let operation = await client.readImportStatus(operationId);
  for (let polls = 0; operation.status === "running"; polls += 1) {
    if (polls === MAX_POLLS) throw new Error("The bulk query is still running.");
    await wait(Math.min(FIRST_WAIT_MS * 2 ** polls, MAX_WAIT_MS));
    operation = await client.readImportStatus(operationId);
  }
  if (operation.status !== "completed") {
    throw new Error(`The bulk query ended as ${JSON.stringify(operation)}`);
  }

  // The script keeps every row to compare them. The import itself must not.
  const variants = new Map<string, ImportedVariant>();
  const levels: ImportedLevel[] = [];
  let rows = 0;
  let chunks = 0;
  let position = 0;
  for (let done = false; !done; ) {
    const chunk = await client.readImportChunk(operationId, position);
    if (chunk.status !== "read") {
      throw new Error(`The result is not readable: ${chunk.status}`);
    }
    for (const variant of chunk.variants) {
      variants.set(variant.variantId, variant);
    }
    levels.push(...chunk.levels);
    rows += chunk.variants.length + chunk.levels.length;
    chunks += 1;
    ({ position, done } = chunk);
  }

  if (rows !== operation.rowCount) {
    throw new Error(
      `Shopify counted ${operation.rowCount} rows, but the file has ${rows}.`,
    );
  }
  const orphans = levels.filter(({ variantId }) => !variants.has(variantId));
  if (orphans.length > 0) {
    throw new Error(`${orphans.length} stock levels have no variant.`);
  }

  const all = [...variants.values()];
  const tracked = all.filter((variant) => variant.tracked).length;
  print(`Rows: ${rows} in ${chunks} chunks, ${position} bytes`);
  print(
    `Variants: ${all.length} (${tracked} tracked, ${all.length - tracked} not tracked)`,
  );
  print(`Empty SKUs: ${all.filter(({ sku }) => sku === "").length}`);
  const duplicates = duplicateSkus(all);
  print(
    `Duplicate SKUs: ${duplicates.length}${duplicates.length ? ` (${duplicates.join(", ")})` : ""}`,
  );
  for (const { id, name, active } of locations) {
    const count = levels.filter(({ locationId }) => locationId === id).length;
    print(`${name}${active ? "" : " (inactive)"}: ${count} stock levels`);
  }
  const known = new Set(locations.map(({ id }) => id));
  const unknown = levels.filter(({ locationId }) => !known.has(locationId));
  print(`Stock levels at an unlisted location: ${unknown.length}`);
}

function duplicateSkus(variants: ImportedVariant[]) {
  const counts = new Map<string, number>();
  for (const { sku } of variants) {
    if (sku !== "") counts.set(sku, (counts.get(sku) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count > 1).map(([sku]) => sku);
}
