import type { Page } from "@playwright/test";
import { expect, test } from "./session";
import { generateStock } from "./stock-data";
import { staff } from "./users";

// Product 3 of the generated stock. The other save tests use the variants before this one.
const { sku } = generateStock().variants[40];

const rows = (page: Page) =>
  page.getByRole("table", { name: "Activity" }).getByRole("row").filter({ hasText: sku });

test("a save appears in the activity feed and can be filtered", async ({ page }) => {
  await page.goto(`/?search=${sku}&sort=sku`);
  await page
    .getByRole("row")
    .filter({ hasText: sku })
    .getByRole("gridcell")
    .nth(2)
    .dblclick();
  const editor = page.getByLabel(/^Available for/);
  await editor.fill("7007");
  await editor.press("Enter");
  await page.getByRole("link", { name: /^Review changes/ }).click();
  await page.getByRole("button", { name: /^Save 1 change to Shopify$/ }).click();
  await expect(page.getByText("Finished: 1 saved in Shopify")).toBeVisible();

  await page.getByRole("link", { name: "Activity", exact: true }).click();
  await expect(rows(page)).toContainText([/Stock saved.*to 7,007/]);
  await expect(rows(page)).toContainText([staff.name]);

  await page.getByLabel("SKU").fill(sku.toLowerCase());
  await page.getByLabel("What").selectOption({ label: "Conflict" });
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText("No activity matches these filters")).toBeVisible();
  await expect(page).toHaveURL(/type=stock_conflict/);

  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByLabel("What")).toHaveValue("");

  await rows(page).getByRole("link", { name: "Open save" }).click();
  await expect(page.getByRole("table", { name: "Saved changes" })).toContainText(sku);
});
