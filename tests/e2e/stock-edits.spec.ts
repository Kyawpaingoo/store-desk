import type { Page } from "@playwright/test";
import type { StockPage } from "@/modules/stock/stock-query";
import { expect, test } from "./session";

const LOCATION = "City shop";
const SKUS = [
  "SHI-CAN-BIR-0002-BLA-S",
  "SHI-CAN-BIR-0002-BLA-M",
];

const cellOf = (page: Page, sku: string) =>
  page.getByRole("row").filter({ hasText: sku }).getByRole("gridcell").nth(2);
const editor = (page: Page) => page.getByLabel(/^Available for/);
const review = (page: Page) =>
  page.getByRole("link", { name: /^Review changes/ });

/** Every later answer of the server has this number, as if Shopify had changed it. */
async function changeStock(page: Page, sku: string, available: number) {
  await page.route("**/api/stock?*", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as StockPage;
    const rows = body.rows.map((row) =>
      row.sku === sku ? { ...row, available } : row,
    );
    await route.fulfill({ response, json: { ...body, rows } });
  });
}

async function openGrid(page: Page) {
  await page.goto("/?search=SHI-CAN-BIR&sort=sku");
  await expect(page.getByRole("grid", { name: "Stock" })).toBeVisible();
}

async function edit(page: Page, sku: string, value: string) {
  await cellOf(page, sku).dblclick();
  await editor(page).fill(value);
  await editor(page).press("Enter");
}

const paste = (page: Page, text: string) =>
  page.locator(":focus").evaluate((element, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", value);
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, text);

test("editing by keyboard, with an error for a wrong value", async ({
  page,
}) => {
  await openGrid(page);
  const first = page.locator("tr[aria-rowindex='2']").getByRole("gridcell");
  await first.nth(2).click();
  await page.keyboard.press("7");
  await expect(editor(page)).toHaveValue("7");
  await editor(page).fill("1000001");
  await editor(page).press("Enter");
  await expect(editor(page)).toHaveAttribute("aria-invalid", "true");
  await expect(
    page.getByText("Enter a whole number from 0 to 1,000,000."),
  ).toBeVisible();

  await editor(page).fill("700");
  await editor(page).press("Enter");
  await expect(first.nth(2)).toContainText("700");
  await expect(
    page.locator("tr[aria-rowindex='3']").getByRole("gridcell").nth(2),
  ).toBeFocused();

  await page.keyboard.press("8");
  await page.keyboard.press("Escape");
  await expect(review(page)).toHaveText("Review changes (1)");
});

test("a changed number is shown, and the edit keeps the first number", async ({
  page,
}) => {
  await openGrid(page);
  const seen = await cellOf(page, SKUS[0]).innerText();
  await edit(page, SKUS[0], "60");

  await changeStock(page, SKUS[0], 45);
  const row = page.getByRole("row").filter({ hasText: SKUS[0] });
  await expect(row).toContainText("Changed in Shopify", { timeout: 20_000 });
  await expect(row).toContainText("60");
  await edit(page, SKUS[0], "61");

  await review(page).click();
  const line = page.getByRole("row").filter({ hasText: SKUS[0] });
  await expect(line.getByRole("cell").nth(2)).toHaveText(seen);
  await expect(line.getByRole("cell").nth(3)).toHaveText("61");
  await expect(line).toContainText("45");
});

test("a row that moves to another page takes no typing with it", async ({
  page,
}) => {
  await page.goto("/?sort=sku");
  const row = page.locator("tr[aria-rowindex='4']");
  const sku = await row.getByRole("rowheader").innerText();
  await cellOf(page, sku).dblclick();
  await editor(page).fill("12");

  // Moves the row to the end, as a new number does in a list sorted by quantity.
  await page.route("**/api/stock?*", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as StockPage;
    const moved = body.rows.filter((item) => item.sku === sku);
    const others = body.rows.filter((item) => item.sku !== sku);
    await route.fulfill({
      response,
      json: { ...body, rows: [...others, ...moved] },
    });
  });
  await expect(page.getByText(/moved to another page or left the list/)).toBeVisible({
    timeout: 20_000,
  });

  await expect(row.getByRole("rowheader")).toBeFocused();
  await page.keyboard.type("5");
  await page.keyboard.press("Enter");
  await paste(page, "7001\r\n7002");
  await expect(page.getByText(/^Nothing was pasted/)).toBeVisible();
  await expect(editor(page)).toBeHidden();
  await expect(review(page)).toBeHidden();
});

test("a pasted column fills the cells below and lists what was refused", async ({
  page,
}) => {
  await openGrid(page);
  await page
    .locator("tr[aria-rowindex='2']")
    .getByRole("gridcell")
    .nth(2)
    .click();
  await paste(page, "2,001\r\nabc\r\n2003\r\n");

  await expect(page.getByText(/^2 cells filled\. 1 value not/)).toBeVisible();
  const cell = (row: number) =>
    page.locator(`tr[aria-rowindex='${row}']`).getByRole("gridcell").nth(2);
  await expect(cell(2)).toContainText("2,001");
  await expect(cell(4)).toContainText("2,003");
  await expect(review(page)).toHaveText("Review changes (2)");
});

test("a paste goes on over the end of the page", async ({ page }) => {
  await page.goto("/?sort=available&direction=desc");
  const quantity = (row: number) =>
    page.locator(`tr[aria-rowindex='${row + 1}']`).getByRole("gridcell").nth(2);
  await quantity(50).click();
  await paste(page, "4001\r\n4002\r\n4003");

  await expect(quantity(50)).toContainText("4,001");
  await expect(review(page)).toHaveText("Review changes (3)");
  await page
    .getByRole("navigation", { name: "Stock pages" })
    .getByRole("button", { name: "Next" })
    .click();
  await expect(quantity(51)).toContainText("4,002");
  await expect(quantity(52)).toContainText("4,003");
});

test("edits stay between pages and views until they are removed", async ({
  page,
}) => {
  await openGrid(page);
  await edit(page, SKUS[0], "3001");
  await edit(page, SKUS[1], "3002");

  await page.getByLabel("Search").fill("");
  await page.getByLabel("Location").selectOption("Main warehouse");
  await expect(review(page)).toHaveText("Review changes (2)");
  await page.getByLabel("Location").selectOption(LOCATION);
  await page.getByLabel("Edited rows only").click();
  await expect(page.locator("tbody tr[data-index]")).toHaveCount(2);

  await review(page).click();
  await page.getByLabel("Note (optional)").fill("Monthly count");
  await expect(
    page.getByRole("button", { name: "Save 2 changes to Shopify" }),
  ).toBeVisible();
  await page.goBack();
  await expect(review(page)).toHaveText("Review changes (2)");
  await review(page).click();
  await expect(page.getByLabel("Note (optional)")).toHaveValue("Monthly count");

  await page.getByRole("button", { name: `Remove ${SKUS[0]}` }).click();
  await expect(page.getByText("1 change", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Discard all" }).click();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page.getByText("No changes to review")).toBeVisible();
});

test("leaving with edits asks first", async ({ page }) => {
  await openGrid(page);
  await edit(page, SKUS[0], "3001");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("alertdialog", { name: "Sign out and lose 1 edit?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Stay signed in" }).click();

  const dialog = page.waitForEvent("dialog");
  const reload = page.reload().catch(() => null);
  expect((await dialog).type()).toBe("beforeunload");
  await (await dialog).accept();
  await reload;
  await expect(page.getByRole("grid", { name: "Stock" })).toBeVisible();
  await expect(review(page)).toBeHidden();
});
