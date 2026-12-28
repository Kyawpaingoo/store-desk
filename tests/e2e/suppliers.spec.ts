import type { Page } from "@playwright/test";
import { expect, managerTest, test } from "./session";
import { generateStock } from "./stock-data";

// Product 4 of the generated stock.
const { sku, productTitle } = generateStock().variants[64];

const dialog = (page: Page) => page.getByRole("dialog");
const itemRow = (page: Page) =>
  page.getByRole("table", { name: /^Items/ }).getByRole("row").filter({ hasText: sku });

async function addSupplier(page: Page, name: string) {
  await page.goto("/suppliers");
  await page.getByRole("button", { name: "Add supplier" }).click();
  await dialog(page).getByLabel("Name").fill(name);
  await dialog(page).getByLabel("Currency").selectOption("USD");
  await dialog(page).getByRole("button", { name: "Add supplier" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

managerTest("a manager adds a supplier and changes its items", async ({ page }) => {
  await addSupplier(page, "Lanna Textiles");
  await expect(page.getByText("The lead time is not set")).toBeVisible();

  await page.getByRole("button", { name: "Add item" }).click();
  await dialog(page).getByRole("button", { name: "Add item" }).click();
  await expect(dialog(page).getByText("Choose a variant.")).toBeVisible();
  await expect(dialog(page).getByText("Enter an amount.")).toBeVisible();
  await expect(dialog(page).getByLabel("Item", { exact: true })).toBeFocused();

  await dialog(page).getByLabel("Item", { exact: true }).fill(sku.toLowerCase());
  await dialog(page).getByRole("radio", { name: sku }).check();
  await dialog(page).getByLabel("Unit cost in USD").fill("1234.50");
  await dialog(page).getByLabel("Preferred supplier for this item").check();
  await dialog(page).getByRole("button", { name: "Add item" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(itemRow(page)).toContainText(productTitle);
  await expect(itemRow(page)).toContainText("USD 1,234.50");
  await expect(itemRow(page)).toContainText("Not set");
  await expect(itemRow(page)).toContainText("Preferred");

  await itemRow(page).getByRole("button", { name: `Edit ${sku}`, exact: true }).click();
  await dialog(page).getByLabel("Carton size").fill("24");
  await dialog(page).getByRole("button", { name: "Save item" }).click();
  await expect(itemRow(page).getByRole("cell", { name: "24", exact: true })).toBeVisible();
  await expect(itemRow(page)).not.toContainText("Not set");

  await itemRow(page).getByRole("button", { name: /^Edit safety stock/ }).click();
  await dialog(page).getByLabel("Safety stock").fill("10");
  await dialog(page).getByLabel("Cover days").fill("45");
  await dialog(page).getByRole("button", { name: "Save settings" }).click();
  await expect(itemRow(page)).toContainText("45 days");

  await page.getByRole("button", { name: "Edit supplier" }).click();
  await dialog(page).getByLabel("Lead time").fill("two weeks");
  await dialog(page).getByRole("button", { name: "Save supplier" }).click();
  await expect(dialog(page).getByText(/^Enter a whole number/)).toBeVisible();
  await dialog(page).getByLabel("Lead time").fill("14");
  await dialog(page).getByRole("button", { name: "Save supplier" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "14 days" })).toBeVisible();

  await page.getByRole("link", { name: "All suppliers" }).click();
  const supplierRow = page.getByRole("row").filter({ hasText: "Lanna Textiles" });
  await expect(supplierRow).toContainText("14 days");
  await expect(supplierRow.getByRole("cell", { name: "1", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Lanna Textiles" }).click();
  await itemRow(page).getByRole("button", { name: `Remove ${sku}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("No items yet")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Items/ })).toBeFocused();
});

managerTest("the server's message about a used name shows at the field", async ({ page }) => {
  await addSupplier(page, "Mill & Loom");
  await page.goto("/suppliers");
  await page.getByRole("button", { name: "Add supplier" }).click();
  await dialog(page).getByLabel("Name").fill("Mill & Loom");
  await dialog(page).getByLabel("Currency").selectOption("GBP");
  await dialog(page).getByRole("button", { name: "Add supplier" }).click();

  await expect(dialog(page).getByLabel("Name")).toBeFocused();
  await expect(dialog(page).getByLabel("Name")).toHaveAccessibleDescription(
    "Another supplier already has this name.",
  );
  await expect(dialog(page).getByRole("alert")).toContainText("Not saved");
});

managerTest("a dialog stays open until the answer of its request is there", async ({ page }) => {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/suppliers", async (route) => {
    await answered;
    await route.fulfill({ status: 500, body: "" });
  });
  await page.goto("/suppliers");
  await page.getByRole("button", { name: "Add supplier" }).click();
  await dialog(page).getByLabel("Name").fill("Slow Mill");
  await dialog(page).getByLabel("Currency").selectOption("USD");
  await dialog(page).getByRole("button", { name: "Add supplier" }).click();
  await expect(dialog(page).getByRole("button", { name: "Saving..." })).toBeVisible();

  await page.keyboard.press("Escape");
  await dialog(page).getByRole("button", { name: "Cancel" }).click({ force: true });
  answer();
  await expect(dialog(page).getByRole("alert")).toContainText("Not saved");

  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Add supplier" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveCount(0);
});

managerTest("a manager adds an exchange rate", async ({ page }) => {
  await page.goto("/suppliers");
  await page.getByRole("link", { name: "Exchange rates" }).click();
  await page.getByRole("button", { name: "Add rate" }).click();
  await dialog(page).getByLabel("From").selectOption("USD");
  await dialog(page).getByLabel("To", { exact: true }).selectOption("THB");
  await dialog(page).getByLabel("Rate", { exact: true }).fill("35.1234");
  await dialog(page).getByRole("button", { name: "Add rate" }).click();
  await expect(dialog(page)).toHaveCount(0);

  const current = page.getByRole("table", { name: "Current rates" });
  await expect(current.getByRole("row", { name: /^USD to THB/ })).toContainText(
    "1 USD = 35.1234 THB",
  );
  await expect(current.getByRole("row", { name: /^THB to USD/ })).toContainText("No rate");
  await expect(page.getByRole("table", { name: "History" })).toContainText("In use");
});

test("staff can read suppliers and rates but not change them", async ({
  page,
  browser,
  managerSession,
}) => {
  const context = await browser.newContext({ storageState: managerSession });
  await addSupplier(await context.newPage(), "Harbour Mills");
  await context.close();

  await page.goto("/");
  await page.getByRole("link", { name: "Suppliers" }).click();
  await page.getByRole("link", { name: "Harbour Mills" }).click();
  await expect(page.getByText("No items yet")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);

  await page.getByRole("link", { name: "All suppliers" }).click();
  await page.getByRole("link", { name: "Exchange rates" }).click();
  await expect(page.getByRole("table", { name: "Current rates" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);

  const response = await page.request.post("/api/fx-rates", {
    headers: { origin: new URL(page.url()).origin },
    data: { fromCurrency: "USD", toCurrency: "THB", rate: "1" },
  });
  expect(response.status()).toBe(403);
});

test("an unknown supplier shows not found", async ({ page }) => {
  await page.goto("/suppliers/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("This supplier does not exist")).toBeVisible();
  await page.goto("/suppliers/not-an-id");
  await expect(page.getByText("This supplier does not exist")).toBeVisible();
});

test("the pages open from a menu on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/suppliers");
  await page.getByRole("button", { name: /^Menu/ }).press("Enter");
  await page.getByRole("link", { name: "Activity" }).press("Enter");

  await expect(page.getByRole("heading", { name: "Activity", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Menu/ })).toHaveText(/Activity/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
