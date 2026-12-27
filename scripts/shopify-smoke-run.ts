import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import type {
  CatalogLocation,
  CatalogVariant,
} from "@/modules/shopify/catalog-read";
import type { ItemStock } from "@/modules/shopify/inventory-read";
import type { ShopifyClient } from "@/modules/shopify/shopify-client";
import { MAX_QUANTITY } from "@/modules/shopify/stock-change";

const LISTED_VARIANTS = 10;
const ITEM_PREFIX = "gid://shopify/InventoryItem/";
const LOCATION_PREFIX = "gid://shopify/Location/";

export const USAGE = `Usage:
  bun run shopify:smoke
    Lists some variants and their stock.
  bun run shopify:smoke --sku <sku> --location <name> --to <number>
    Shows the planned change and stops. Use --item <id> instead of --sku for a shared or empty SKU.
  Add --from <number> --apply, as the plan prints them, to write to the store.`;

export interface SmokeDeps {
  client: Pick<ShopifyClient, "readStock" | "setStock">;
  catalog: {
    listVariants(first: number): Promise<CatalogVariant[]>;
    findVariantsBySku(sku: string): Promise<CatalogVariant[]>;
    findVariantByItem(inventoryItemId: string): Promise<CatalogVariant | null>;
    listLocations(): Promise<CatalogLocation[]>;
    readStockOfItems(inventoryItemIds: string[]): Promise<ItemStock[]>;
  };
  print(line: string): void;
}

type SmokeArgs =
  | { mode: "list" }
  | {
      mode: "change";
      sku?: string;
      inventoryItemId?: string;
      location: string;
      to: number;
      from?: number;
      apply: boolean;
    };

export function parseSmokeArgs(args: string[]): SmokeArgs {
  const { values } = parseArgs({
    args,
    options: {
      sku: { type: "string" },
      item: { type: "string" },
      location: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      apply: { type: "boolean", default: false },
    },
  });
  const { sku, item, location, from, to, apply } = values;

  if (Object.keys(values).length === 1 && !apply) return { mode: "list" };
  if ((sku === undefined) === (item === undefined) || sku === "") {
    throw new Error(`Give either --sku or --item.\n${USAGE}`);
  }
  if (!location || to === undefined) {
    throw new Error(`Give --location and --to.\n${USAGE}`);
  }
  if (apply && from === undefined) {
    throw new Error(
      "--apply needs --from. Run without --apply first, then use the command it prints.",
    );
  }

  return {
    mode: "change",
    sku,
    inventoryItemId: item === undefined ? undefined : itemIdFrom(item),
    location,
    to: wholeNumber("--to", to, 0),
    from:
      from === undefined
        ? undefined
        : wholeNumber("--from", from, -MAX_QUANTITY),
    apply,
  };
}

/** Returns false when the change was not confirmed. */
export async function runSmoke(
  args: SmokeArgs,
  { client, catalog, print }: SmokeDeps,
): Promise<boolean> {
  if (args.mode === "list") {
    await printVariants(catalog, print);
    return true;
  }

  const variant = await findVariant(args, catalog);
  if (!variant.tracked) {
    throw new Error("Shopify does not track stock for this variant.");
  }
  const location = findLocation(await catalog.listLocations(), args.location);
  const position = {
    inventoryItemId: variant.inventoryItemId,
    locationId: location.id,
  };

  const before = await client.readStock(position);
  if (!before) throw new Error("This variant is not stocked at the location.");
  if (args.from !== undefined && args.from !== before.available) {
    throw new Error(
      `Shopify now holds ${before.available}, not ${args.from}. Nothing was changed. Run without --from and --apply to plan again.`,
    );
  }
  if (args.to === before.available) {
    throw new Error(`The number is already ${args.to}. Nothing to change.`);
  }

  const commandFor = (from: number, to: number) =>
    changeCommand(variant, location, from, to);

  print(`Variant: ${variant.title}`);
  print(`SKU: ${variant.sku || "none"}`);
  print(`Location: ${location.name}`);
  print(`Change: ${before.available} -> ${args.to}`);

  if (!args.apply) {
    print("Nothing was changed. To write this change to the store, run:");
    print(commandFor(before.available, args.to));
    return true;
  }

  const result = await client.setStock({
    ...position,
    quantity: args.to,
    changeFromQuantity: before.available,
    idempotencyKey: randomUUID(),
  });

  if (result.status === "stale") {
    print("Result: stale. The number changed in Shopify. Nothing was written.");
    return false;
  }
  if (result.status === "rejected" || result.status === "not_run") {
    print(`Result: ${result.status} (${result.code}). Nothing was written.`);
    return false;
  }

  print(
    result.status === "applied"
      ? `Result: applied. Shopify recorded it at ${result.changedAt?.toISOString() ?? "no time"}.`
      : `Result: unknown (${result.reason}). The change may or may not have been made.`,
  );
  // Printed before the read, so a failed read cannot hide it.
  if (before.available >= 0) {
    print("To restore the original number, run:");
    print(commandFor(args.to, before.available));
  } else {
    print(
      `The original number was ${before.available}. Only the Shopify admin can restore a negative number.`,
    );
  }

  const after = await client.readStock(position);
  print(
    after
      ? `Shopify now holds ${after.available}, updated at ${after.updatedAt.toISOString()}.`
      : "Shopify no longer reports a number here.",
  );
  return result.status === "applied" && after?.available === args.to;
}

async function printVariants(
  catalog: SmokeDeps["catalog"],
  print: SmokeDeps["print"],
) {
  const variants = await catalog.listVariants(LISTED_VARIANTS);
  const stock = await catalog.readStockOfItems(
    variants.map((variant) => variant.inventoryItemId),
  );
  const levelsOf = new Map(
    stock.map((item) => [item.inventoryItemId, item.levels]),
  );

  for (const { inventoryItemId, sku, title, tracked } of variants) {
    const levels = (levelsOf.get(inventoryItemId) ?? [])
      .map(({ location, available }) => `${location} ${available}`)
      .join(", ");
    print(
      `${sku || `item ${numericId(inventoryItemId)}`} | ${title} | ${tracked ? levels : "not tracked"}`,
    );
  }
  print("");
  print(USAGE);
}

async function findVariant(
  { sku, inventoryItemId }: { sku?: string; inventoryItemId?: string },
  catalog: SmokeDeps["catalog"],
) {
  if (inventoryItemId !== undefined) {
    const variant = await catalog.findVariantByItem(inventoryItemId);
    if (!variant) throw new Error("No inventory item has this ID.");
    return variant;
  }

  const matches = await catalog.findVariantsBySku(sku ?? "");
  const [variant] = matches;
  if (!variant) throw new Error(`No variant has the SKU ${sku}.`);
  if (matches.length > 1 || variant.otherItemsWithSku > 0) {
    const ids = matches.map((match) => numericId(match.inventoryItemId));
    throw new Error(
      `More than one variant has the SKU ${sku}. Use --item with one of: ${ids.join(", ")}.`,
    );
  }
  return variant;
}

function findLocation(locations: CatalogLocation[], wanted: string) {
  const matches = locations.filter(
    ({ id, name }) => name === wanted || numericId(id) === wanted,
  );
  const [location] = matches;
  if (!location || matches.length > 1) {
    const names = locations.map(({ id, name }) => `${name} (${numericId(id)})`);
    throw new Error(
      `${location ? "More than one" : "No"} location is called "${wanted}". Locations: ${names.join(", ")}.`,
    );
  }
  return location;
}

function changeCommand(
  variant: CatalogVariant,
  location: CatalogLocation,
  from: number,
  to: number,
) {
  // Other characters can mean something to the shell, so the ID is used instead.
  const target =
    /^\w[\w.-]*$/.test(variant.sku) && variant.otherItemsWithSku === 0
      ? `--sku ${variant.sku}`
      : `--item ${numericId(variant.inventoryItemId)}`;
  const place = /^\w[\w .-]*$/.test(location.name)
    ? `"${location.name}"`
    : numericId(location.id);
  return `bun run shopify:smoke ${target} --location ${place} --from=${from} --to ${to} --apply`;
}

function itemIdFrom(value: string) {
  const id = value.startsWith(ITEM_PREFIX) ? numericId(value) : value;
  if (!/^\d+$/.test(id)) throw new Error("--item must be an inventory item ID.");
  return ITEM_PREFIX + id;
}

function numericId(gid: string) {
  return gid.replace(ITEM_PREFIX, "").replace(LOCATION_PREFIX, "");
}

function wholeNumber(name: string, value: string, min: number) {
  const number = /^-?\d+$/.test(value) ? Number(value) : NaN;
  if (!(number >= min && number <= MAX_QUANTITY)) {
    throw new Error(
      `${name} must be a whole number from ${min} to ${MAX_QUANTITY}.`,
    );
  }
  return number;
}
