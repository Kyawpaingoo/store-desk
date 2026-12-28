import type { APIRequestContext, Page } from "@playwright/test";
import { formatCount } from "@/components/format";
import { calculateReorder } from "@/modules/reorder";
import { testEnv } from "../support/test-env";
import { expect, test } from "./session";
import { generateStock, SOLD_UNITS } from "./stock-data";

const { variants, stockLevels } = generateStock();
// Product 5 of the generated stock. The third one gets no supplier.
const [first, second, third] = [80, 81, 82].map((index) => variants[index]);

// A failed test starts a new worker, which needs names that are not used yet.
const run = Date.now();
const MILL = `Mill ${run}`;
const LOOM = `Loom ${run}`;
const supplierIds: Record<string, string> = {};

let manager: APIRequestContext;

async function send(method: "post" | "patch", path: string, data: unknown) {
  const response = await manager[method](path, { data });
  expect(response.ok(), `${path} gave ${response.status()}`).toBe(true);
  return (await response.json()) as { id: string };
}

function prefer(supplier: string, variantId: string) {
  return send("post", `/api/suppliers/${supplierIds[supplier]}/items`, {
    variantId,
    unitCost: "4.35",
    cartonSize: 24,
    minimumOrder: 0,
    preferred: true,
  });
}

test.beforeAll(async ({ playwright, managerSession }, { project }) => {
  const baseURL = project.use.baseURL ?? "";
  manager = await playwright.request.newContext({
    baseURL,
    storageState: managerSession,
    extraHTTPHeaders: { origin: baseURL },
  });
  for (const name of [MILL, LOOM]) {
    const details = { name, email: null, currency: "USD", leadTimeDays: 14 };
    supplierIds[name] = (await send("post", "/api/suppliers", details)).id;
  }
  await prefer(MILL, first.id);
  await prefer(LOOM, second.id);

  const { CRON_SECRET } = testEnv("", "");
  const sales = await manager.post("/api/cron/sales", {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
  });
  expect(sales.ok()).toBe(true);
});

test.afterAll(() => manager.dispose());

function suggestionFor(place: 0 | 1) {
  const [index, unitsSold28Days] = SOLD_UNITS[place];
  const result = calculateReorder({
    unitsSold28Days,
    available: stockLevels
      .filter(({ variantId }) => variantId === variants[index].id)
      .reduce((total, { available }) => total + available, 0),
    safetyStock: 0,
    coverDays: 30,
    onOrder: 0,
    hasSupplier: true,
    leadTimeDays: 14,
    cartonSize: 24,
    minimumOrder: 0,
  });
  if (result.status !== "calculated") throw new Error("No calculation.");
  return result.suggested;
}

const row = (page: Page, { sku }: { sku: string }) =>
  page.getByRole("row").filter({ hasText: sku });
const total = (page: Page) => page.getByRole("region", { name: "Total" });
const createButton = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: /^Create \d+ orders?$/ });

async function openReorder(page: Page) {
  await page.goto("/reorder");
  await page.getByLabel("Search").fill(first.sku.slice(0, 16));
  await expect(row(page, first)).toBeVisible();
}

/** Orders the first variant and opens the draft. */
async function createDraft(page: Page) {
  await openReorder(page);
  await page.getByLabel(`Quantity of ${first.sku}`).fill("120");
  await page.getByLabel(`Select ${first.sku}`).check();
  await page.getByRole("button", { name: "Create orders" }).click();
  await createButton(page).click();
  await page.getByRole("region", { name: "Created orders" }).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: /^PO-/ })).toBeVisible();
}

test("from a suggestion to a submitted order", async ({ page }) => {
  const suggested = suggestionFor(0);
  await openReorder(page);
  await expect(page.getByText(/^Sales of .+ to .+, read/)).toBeVisible();
  await expect(row(page, first)).toContainText("2,800");
  await expect(row(page, first)).toContainText(formatCount(suggested));
  await expect(row(page, third)).toContainText("No preferred supplier");
  await expect(row(page, third).getByRole("checkbox")).toHaveCount(0);

  await row(page, first).getByRole("button", { name: /^Why this number/ }).click();
  const why = page.getByRole("dialog");
  await expect(why).toContainText("2,800 sold / 28 days");
  await expect(why.getByRole("listitem").last()).toContainText(formatCount(suggested));
  await page.keyboard.press("Escape");

  await page.getByLabel(`Quantity of ${first.sku}`).fill("120");
  await expect(row(page, first)).toContainText(formatCount(suggested));
  await page.getByLabel(`Select ${first.sku}`).check();
  await page.getByLabel(`Select ${second.sku}`).check();
  await page.getByRole("button", { name: "Create orders" }).click();
  await expect(page.getByRole("dialog")).toContainText("Create 2 orders?");
  await expect(page.getByRole("dialog").getByRole("listitem")).toHaveText([
    `${LOOM}1 item`,
    `${MILL}1 item`,
  ]);
  await createButton(page).click();
  const created = page.getByRole("region", { name: "Created orders" });
  await expect(created).toBeFocused();
  await created.getByRole("listitem").filter({ hasText: MILL }).getByRole("link").click();

  await expect(row(page, first)).toContainText(formatCount(suggested));
  await expect(total(page)).toContainText("USD 522.00");
  await page.getByLabel("Freight in USD").fill("60");
  await page.getByLabel("Duty in percent").fill("5");
  await expect(total(page)).toContainText("USD 608.10");

  // Submitting is refused while there are changes that are not saved.
  await page.getByRole("button", { name: "Submit order" }).click({ force: true });
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByText("These changes are not saved")).toBeVisible();

  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(total(page)).toContainText("USD 608.10");
  await page.reload();
  await expect(total(page)).toContainText("USD 608.10");

  await page.getByRole("button", { name: "Submit order" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("saves the exchange rates");
  await page.getByRole("alertdialog").getByRole("button", { name: "Submit order" }).click();
  await expect(page.getByText("Submitted", { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  await expect(total(page)).toContainText("USD 608.10");

  const number = await page.getByRole("heading", { level: 1 }).innerText();
  await page.getByRole("link", { name: "All orders" }).click();
  await expect(page.getByRole("row").filter({ hasText: number })).toContainText("Submitted");
});

test("an item on an open order shows a warning", async ({ page }) => {
  await openReorder(page);
  await page.getByLabel(`Quantity of ${second.sku}`).fill("48");
  await page.getByLabel(`Select ${second.sku}`).check();
  await page.getByRole("button", { name: "Create orders" }).click();
  await createButton(page).click();
  const created = page.getByRole("region", { name: "Created orders" });
  const number = await created.getByRole("link").innerText();
  const warning = `On draft ${number} (48)`;
  await expect(row(page, second).getByRole("link", { name: warning })).toBeVisible();

  await page.getByLabel(`Select ${second.sku}`).check();
  await page.getByRole("button", { name: "Create orders" }).click();
  await expect(page.getByRole("dialog")).toContainText("1 item already on an open order");
  await expect(page.getByRole("dialog")).toContainText(warning);
  await createButton(page).click();
  await expect(created.getByRole("link")).not.toHaveText(number);

  await row(page, second).getByRole("button", { name: /more open orders/ }).click();
  await page.getByRole("dialog").getByRole("link", { name: warning }).click();
  await expect(page.getByRole("heading", { level: 1, name: number })).toBeVisible();
});

test("a lost answer does not create the orders twice", async ({ page }) => {
  const ids: string[] = [];
  await page.route("**/api/purchase-orders", async (route) => {
    ids.push(route.request().postDataJSON().clientRequestId);
    const response = await route.fetch();
    if (ids.length === 1) await route.abort();
    else await route.fulfill({ response });
  });
  await openReorder(page);
  await page.getByLabel(`Select ${first.sku}`).check();
  await page.getByRole("button", { name: "Create orders" }).click();
  await createButton(page).click();
  await expect(page.getByRole("dialog")).toContainText("It is not certain");

  const answer = page.waitForResponse("**/api/purchase-orders");
  await createButton(page).click();
  expect((await answer).status()).toBe(200);
  expect(new Set(ids).size).toBe(1);
  await expect(page.getByText("1 draft created")).toBeVisible();
});

test("typed values stay when somebody else changed the order", async ({ page, context }) => {
  await createDraft(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel("Duty in percent").fill("5");
  await other.getByRole("button", { name: "Save changes" }).click();
  await expect(other.getByRole("button", { name: "Save changes" })).toHaveCount(0);

  await page.getByLabel("Freight in USD").fill("60");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("main")).toContainText("Somebody else changed this order");
  await page.getByRole("button", { name: "Load the latest version" }).click();

  await expect(page.getByLabel("Duty in percent")).toHaveValue("5");
  await expect(page.getByLabel("Freight in USD")).toHaveValue("60");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(total(page)).toContainText("USD 608.10");
});

test("a new preferred supplier stops the order", async ({ page }) => {
  await openReorder(page);
  await page.getByLabel(`Select ${first.sku}`).check();
  await prefer(LOOM, first.id);

  await page.getByRole("button", { name: "Create orders" }).click();
  await createButton(page).click();
  await expect(page.getByRole("dialog")).toContainText("No order was created");
  await page.getByRole("button", { name: "Load the current list" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(page, first)).toContainText(LOOM);
  await expect(page.getByLabel(`Select ${first.sku}`)).toBeChecked();
});
