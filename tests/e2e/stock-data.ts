import { createHash } from "node:crypto";
import type { ShopOrder } from "@/modules/shopify/shopify-client";

// More than two pages of the grid.
const VARIANT_COUNT = 480;

const COLLECTIONS = [
  "Alder", "Birch", "Cedar", "Coastal", "Dune", "Ember", "Fjord", "Glen",
  "Harbour", "Heath", "Juniper", "Lowland", "Meadow", "Moss", "Northway",
  "Orchard", "Pebble", "Quarry", "Ridge", "Saltmarsh", "Summit", "Tidal",
  "Umber", "Vale", "Willow",
];
const MATERIALS = [
  "Canvas", "Corduroy", "Cotton", "Denim", "Fleece", "Flannel", "Hemp",
  "Linen", "Merino", "Twill",
];
const GARMENTS = [
  "Jacket", "Shirt", "Trousers", "Overshirt", "Hoodie", "Shorts", "Vest",
  "Jumper", "Cardigan", "Skirt",
];
const COLOURS = ["Black", "Navy", "Olive", "Sand"];
const SIZES = ["S", "M", "L", "XL"];

const LOCATIONS = [
  { name: "Main warehouse", shopifyNumber: 900_000_000_001 },
  { name: "City shop", shopifyNumber: 900_000_000_002 },
];

const VARIANTS_PER_PRODUCT = COLOURS.length * SIZES.length;
const FIRST_SHOPIFY_NUMBER = 900_000_000_000_000;
const NEWEST_CHANGE = Date.UTC(2026, 11, 1);
const MINUTE = 60_000;

// Every value comes from the row number, so each run produces the same data.
function digest(key: string) {
  return createHash("sha256").update(key).digest();
}

function stableUuid(key: string) {
  const bytes = digest(key).subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

function stableNumber(key: string, limit: number) {
  return digest(key).readUInt32BE(0) % limit;
}

function code(word: string) {
  return word.slice(0, 3).toUpperCase();
}

function skuFor(index: number) {
  const product = Math.floor(index / VARIANTS_PER_PRODUCT);
  const option = index % VARIANTS_PER_PRODUCT;
  const colour = COLOURS[Math.floor(option / SIZES.length)];
  const { collection, material, garment } = productWords(product);

  return [
    code(garment),
    code(material),
    code(collection),
    String(product + 1).padStart(4, "0"),
    code(colour),
    SIZES[option % SIZES.length],
  ].join("-");
}

function productWords(product: number) {
  return {
    collection: COLLECTIONS[product % COLLECTIONS.length],
    material: MATERIALS[Math.floor(product / 25) % MATERIALS.length],
    garment: GARMENTS[(product + Math.floor(product / 250)) % GARMENTS.length],
  };
}

function availableFor(index: number, location: string) {
  const kind = stableNumber(`kind:${index}:${location}`, 100);
  const amount = stableNumber(`amount:${index}:${location}`, 1_000_000);
  if (kind < 2) return -1 - (amount % 12);
  if (kind < 10) return 0;
  if (kind < 25) return 1 + (amount % 10);
  if (kind < 99) return 11 + (amount % 490);
  return 1_000 + (amount % 9_000);
}

export function generateStock() {
  const locations = LOCATIONS.map(({ name, shopifyNumber }) => ({
    id: stableUuid(`location:${name}`),
    shopifyLocationId: `gid://shopify/Location/${shopifyNumber}`,
    name,
    active: true,
  }));

  const variants = Array.from({ length: VARIANT_COUNT }, (_, index) => {
    const product = Math.floor(index / VARIANTS_PER_PRODUCT);
    const option = index % VARIANTS_PER_PRODUCT;
    const { collection, material, garment } = productWords(product);
    const colour = COLOURS[Math.floor(option / SIZES.length)];
    const duplicate = index % 100 === 99;

    return {
      id: stableUuid(`variant:${index}`),
      shopifyVariantId: `gid://shopify/ProductVariant/${FIRST_SHOPIFY_NUMBER + index}`,
      shopifyInventoryItemId: `gid://shopify/InventoryItem/${FIRST_SHOPIFY_NUMBER + index}`,
      shopifyProductId: `gid://shopify/Product/${FIRST_SHOPIFY_NUMBER + product}`,
      sku: index % 250 === 7 ? "" : skuFor(duplicate ? index - 1 : index),
      productTitle: `${collection} ${material} ${garment}`,
      variantTitle: `${colour} / ${SIZES[option % SIZES.length]}`,
      tracked: index % 50 !== 13,
      deletedAt: index % 400 === 200 ? new Date(NEWEST_CHANGE) : null,
    };
  });

  const stockLevels = variants.flatMap((variant, index) =>
    locations.map((location) => {
      const age = stableNumber(`age:${index}:${location.name}`, 43_200);
      const shopifyUpdatedAt = new Date(NEWEST_CHANGE - age * MINUTE);
      return {
        variantId: variant.id,
        locationId: location.id,
        available: variant.tracked ? availableFor(index, location.name) : 0,
        shopifyUpdatedAt,
        syncedAt: new Date(shopifyUpdatedAt.getTime() + MINUTE),
      };
    }),
  );

  return { locations, variants, stockLevels };
}

/** The units sold in the last 28 days, by the place of the variant in the generated stock. */
export const SOLD_UNITS: [index: number, units: number][] = [
  [80, 2_800],
  [81, 5_600],
];

export function generateOrders(variants: { shopifyVariantId: string }[]): ShopOrder[] {
  return [
    {
      createdAt: new Date(Date.now() - 3 * 24 * 60 * MINUTE),
      cancelled: false,
      lines: SOLD_UNITS.map(([index, units]) => ({
        variantId: variants[index].shopifyVariantId,
        units,
      })),
    },
  ];
}
