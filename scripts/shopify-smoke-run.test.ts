import { beforeEach, describe, expect, test } from "vitest";
import type { CatalogVariant } from "@/modules/shopify/catalog-read";
import { FakeShopify } from "../tests/support/fake-shopify";
import { parseSmokeArgs, runSmoke } from "./shopify-smoke-run";

const itemId = "gid://shopify/InventoryItem/1";
const locationId = "gid://shopify/Location/2";
const plan = ["--sku", "TEE-S", "--location", "Main warehouse", "--to", "20"];
const apply = [...plan, "--from", "12", "--apply"];

let shopify: FakeShopify;
let variants: CatalogVariant[];
let lines: string[];
let locationName: string;

const variant = (values: Partial<CatalogVariant> = {}): CatalogVariant => ({
  inventoryItemId: itemId,
  sku: "TEE-S",
  title: "Tee, S",
  tracked: true,
  otherItemsWithSku: 0,
  ...values,
});

beforeEach(() => {
  shopify = new FakeShopify([
    { inventoryItemId: itemId, locationId, available: 12 },
  ]);
  variants = [variant()];
  lines = [];
  locationName = "Main warehouse";
});

function run(args: string[]) {
  return runSmoke(parseSmokeArgs(args), {
    client: shopify,
    catalog: {
      listVariants: async () => variants,
      findVariantsBySku: async (sku) =>
        variants.filter((match) => match.sku === sku),
      findVariantByItem: async (id) =>
        variants.find((match) => match.inventoryItemId === id) ?? null,
      listLocations: async () => [
        { id: locationId, name: locationName, active: true },
      ],
      readStockOfItems: async () => [
        {
          inventoryItemId: itemId,
          levels: [{ location: "Main warehouse", available: 12 }],
        },
      ],
    },
    print: (line) => lines.push(line),
  });
}

describe("without --apply", () => {
  test("no arguments list the stock", async () => {
    expect(await run([])).toBe(true);
    expect(lines[0]).toBe("TEE-S | Tee, S | Main warehouse 12");
    expect(shopify.writes).toHaveLength(0);
  });

  test("a change is only shown, with the command that makes it", async () => {
    expect(await run(plan)).toBe(true);
    expect(lines).toContain("Change: 12 -> 20");
    expect(lines.at(-1)).toBe(
      'bun run shopify:smoke --sku TEE-S --location "Main warehouse" --from=12 --to 20 --apply',
    );
    expect(shopify.writes).toHaveLength(0);
  });

  test("--from alone does not write", async () => {
    await run([...plan, "--from", "12"]);
    expect(shopify.writes).toHaveLength(0);
  });
});

describe("with --apply", () => {
  test("the change is made, read back, and can be restored", async () => {
    expect(await run(apply)).toBe(true);

    expect(shopify.writes).toMatchObject([
      { quantity: 20, changeFromQuantity: 12 },
    ]);
    expect(lines).toContain(
      'bun run shopify:smoke --sku TEE-S --location "Main warehouse" --from=20 --to 12 --apply',
    );
    expect(lines.at(-1)).toContain("Shopify now holds 20");
  });

  test("another number than the planned one stops it", async () => {
    shopify.changeInShopify({ inventoryItemId: itemId, locationId }, 15);

    await expect(run(apply)).rejects.toThrow("Shopify now holds 15, not 12");
    expect(shopify.writes).toHaveLength(0);
  });

  test("an unknown result is not reported as a success", async () => {
    shopify.failNextWrite("timeout_after_applying");

    expect(await run(apply)).toBe(false);
    expect(lines.join("\n")).toContain("Result: unknown (timeout)");
    expect(lines.join("\n")).toContain("--from=20 --to 12 --apply");
  });

  test("a rejection shows the code", async () => {
    shopify.failNextWrite({ rejected: "INVALID_LOCATION" });

    expect(await run(apply)).toBe(false);
    expect(lines.at(-1)).toContain("rejected (INVALID_LOCATION)");
  });

  test("an attempt that never ran shows the code", async () => {
    shopify.failNextWrite({ notRun: "ACCESS_DENIED" });

    expect(await run(apply)).toBe(false);
    expect(lines.at(-1)).toContain("not_run (ACCESS_DENIED)");
  });

  test("a negative original number has no restore command", async () => {
    shopify.changeInShopify({ inventoryItemId: itemId, locationId }, -3);

    expect(await run([...plan, "--from=-3", "--apply"])).toBe(true);
    expect(shopify.writes).toMatchObject([{ changeFromQuantity: -3 }]);
    expect(lines.join("\n")).toContain("The original number was -3.");
    expect(lines.join("\n")).not.toContain("--apply");
  });
});

describe("refused", () => {
  test.each([
    ["two variants with the SKU", () => [variant(), variant()]],
    ["a shared SKU", () => [variant({ otherItemsWithSku: 1 })]],
    ["an untracked variant", () => [variant({ tracked: false })]],
    ["an unknown SKU", () => []],
  ])("%s", async (_name, found) => {
    variants = found();
    await expect(run(apply)).rejects.toThrow();
    expect(shopify.writes).toHaveLength(0);
  });

  test.each([
    [["--apply"], "--sku or --item"],
    [["--sku", "A"], "--location and --to"],
    [[...plan, "--item", "1"], "--sku or --item"],
    [[...plan, "--apply"], "--apply needs --from"],
    [["--item", "x", "--location", "L", "--to", "1"], "--item must be"],
    [["--sku", "A", "--location", "L", "--to", "-1"], "argument is ambiguous"],
    [["--sku", "A", "--location", "L", "--to", "1.5"], "--to must be"],
    [["--sku", "A", "--location", "L", "--to="], "--to must be"],
    [["--force"], "Unknown option"],
  ])("the arguments %j", (args, message) => {
    expect(() => parseSmokeArgs(args)).toThrow(message);
  });

  test("an unknown location, naming the real ones", async () => {
    await expect(
      run(["--sku", "TEE-S", "--location", "Shed", "--to", "1"]),
    ).rejects.toThrow('No location is called "Shed". Locations: Main warehouse');
  });
});

test("a location name with a quote is replaced by its ID", async () => {
  locationName = 'Bob\'s "Shed"';
  await run(["--sku", "TEE-S", "--location", locationName, "--to", "20"]);
  expect(lines.at(-1)).toContain("--location 2 --from=12");
});

test("a SKU the shell could change is replaced by the item ID", async () => {
  variants = [variant({ sku: "TEE $S" })];
  await run(["--item", "1", "--location", "2", "--to", "20"]);
  expect(lines.at(-1)).toContain("--item 1 --location");
});
