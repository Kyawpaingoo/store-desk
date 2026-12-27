import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./session";
import { generateStock } from "./stock-data";
import { FAKE_STORE_URL, type StoreCommand } from "./store-commands";

const LOCATION = "City shop";
const { locations, variants } = generateStock();

const skuOf = (index: number) => variants[index].sku;
const status = (page: Page) =>
  page.getByRole("region", { name: "Save progress" }).getByRole("status");
const batchRow = (page: Page, sku: string) =>
  page
    .getByRole("table", { name: "Saved changes" })
    .getByRole("row")
    .filter({ hasText: sku });
const gridCell = (page: Page, sku: string) =>
  page.getByRole("row").filter({ hasText: sku }).getByRole("gridcell").nth(2);

async function store(request: APIRequestContext, command: StoreCommand = {}) {
  const response = await request.post(`${FAKE_STORE_URL}/test`, {
    data: command,
  });
  return (await response.json()) as { appliedCount: number };
}

function changeInShopify(
  request: APIRequestContext,
  index: number,
  available: number,
) {
  const location = locations.find(({ name }) => name === LOCATION);
  return store(request, {
    change: {
      inventoryItemId: variants[index].shopifyInventoryItemId,
      locationId: location?.shopifyLocationId ?? "",
      available,
    },
  });
}

async function editAndReview(page: Page, changes: [string, number][]) {
  await page.goto("/?search=TRO-CAN-CED&sort=sku");
  for (const [sku, quantity] of changes) {
    await gridCell(page, sku).dblclick();
    const editor = page.getByLabel(/^Available for/);
    await editor.fill(String(quantity));
    await editor.press("Enter");
  }
  await page.getByRole("link", { name: /^Review changes/ }).click();
}

const saveButton = (page: Page) =>
  page.getByRole("button", { name: /^Save \d+ changes? to Shopify$/ });

// Product 3 of the generated stock, which no other test edits.
const FIRST = 32;

test("a save changes Shopify, except where its number is newer", async ({
  page,
  request,
}) => {
  const [saved, changed] = [skuOf(FIRST), skuOf(FIRST + 1)];
  await editAndReview(page, [
    [saved, 5001],
    [changed, 5002],
  ]);
  await changeInShopify(request, FIRST + 1, 4321);
  const before = await store(request);
  await page.getByLabel("Note (optional)").fill("Monthly count");
  await saveButton(page).dblclick();

  await expect(status(page)).toHaveText(
    "Finished: 1 saved in Shopify, 1 in conflict",
  );
  await expect(page.getByText("Note: Monthly count")).toBeVisible();
  await expect(batchRow(page, saved)).toContainText("Saved in Shopify");
  await expect(batchRow(page, changed)).toContainText("Shopify has 4,321");
  expect((await store(request)).appliedCount).toBe(before.appliedCount + 1);

  await page.getByRole("link", { name: "Back to stock" }).click();
  await page.getByLabel("Search").fill("TRO-CAN-CED");
  await expect(gridCell(page, saved)).toContainText("5,001");
  await expect(gridCell(page, changed)).toContainText("4,321");
  await expect(page.getByRole("link", { name: /^Review changes/ })).toBeHidden();
});

test("a line whose answer was lost is retried without a second change", async ({
  page,
  request,
}) => {
  const sku = skuOf(FIRST + 2);
  await editAndReview(page, [[sku, 5003]]);
  const before = await store(request, {
    failNextWrite: "timeout_after_applying",
  });
  await saveButton(page).click();

  await expect(status(page)).toHaveText("Finished: 1 failed");
  await expect(batchRow(page, sku)).toContainText("did not confirm");
  await page.getByRole("button", { name: `Retry ${sku}` }).click();
  await expect(status(page)).toHaveText("Finished: 1 saved in Shopify");
  expect((await store(request)).appliedCount).toBe(before.appliedCount + 1);
});

test("a save continues after the browser was closed", async ({
  page,
  context,
}) => {
  const sku = skuOf(FIRST + 3);
  await editAndReview(page, [[sku, 5004]]);
  await page.route("**/process", (route) => route.abort());
  await saveButton(page).click();
  await expect(page.getByText("It tries again in a few seconds")).toBeVisible();
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto("/batches");
  const item = reopened.getByRole("listitem").filter({ hasText: "Not finished" });
  await item.getByRole("link").click();
  await expect(status(reopened)).toHaveText("Finished: 1 saved in Shopify");
  await expect(batchRow(reopened, sku)).toContainText("Saved in Shopify");
});

test("a refused save keeps the edits", async ({ page }) => {
  const sku = skuOf(FIRST + 4);
  await editAndReview(page, [[sku, 5005]]);
  await page.route("**/api/stock-batches", (route) =>
    route.fulfill({
      status: 409,
      json: { error: { code: "LINES_NOT_SAVABLE", message: "", fields: {} } },
    }),
  );
  await saveButton(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not save" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: sku })).toBeVisible();
});
