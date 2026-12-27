import type { Page } from "@playwright/test";
import { STOCK_PAGE_SIZE, type StockPage } from "@/modules/stock/stock-query";
import { expect, test } from "./session";

const grid = (page: Page) => page.getByRole("grid", { name: "Stock" });
const scroller = (page: Page) => page.locator("div:has(> table)");
const status = (page: Page) => page.getByRole("status");
const header = (page: Page, name: string) =>
  page.getByRole("columnheader", { name, exact: true });
const columnTexts = (page: Page, column: number) =>
  page
    .locator(`tbody tr[data-index] > :nth-child(${column + 1})`)
    .allInnerTexts();

async function openGrid(page: Page, query = "") {
  await page.goto(`/${query}`);
  await expect(grid(page)).toBeVisible();
}

async function sortBy(page: Page, name: string, order: string) {
  await header(page, name).getByRole("button").click();
  await expect(header(page, name)).toHaveAttribute("aria-sort", order);
  await expect(grid(page)).toHaveAttribute("aria-busy", "false");
}

function failStockRequests(page: Page, status: number, code: string) {
  return page.route("**/api/stock?*", (route) =>
    route.fulfill({
      status,
      json: { error: { code, message: "", fields: {} } },
    }),
  );
}

async function holdStockRequests(page: Page) {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(
    "**/api/stock?*",
    async (route) => {
      await promise;
      await route.continue();
    },
    { times: 1 },
  );
  return resolve;
}

const numbers = (texts: string[]) =>
  texts.map((text) => Number(text.replaceAll(",", "")));

test("the first page comes with the document", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));

  await openGrid(page);

  await expect(status(page)).toHaveText("200 rows loaded. Scroll for more.");
  await expect(header(page, "Product")).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await expect(page.getByText("In stock").first()).toBeVisible();
  expect(requests.filter((url) => url.includes("/api/stock"))).toEqual([]);
});

test("scrolling reaches the end with fewer than 60 rows in the page", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 2400 });
  await openGrid(page);

  const result = await scroller(page).evaluate(async (element) => {
    const isAtEnd = () => element.textContent.includes("End of list.");
    const deadline = performance.now() + 90_000;
    let mostRows = 0;
    const observer = new MutationObserver(() => {
      mostRows = Math.max(mostRows, element.querySelectorAll("tr").length);
    });
    observer.observe(element, { childList: true, subtree: true });

    while (!isAtEnd() && performance.now() < deadline) {
      element.scrollTop += element.clientHeight * 0.8;
      await new Promise(requestAnimationFrame);
    }
    element.scrollTop = element.scrollHeight;
    await new Promise((resolve) => setTimeout(resolve, 200));
    observer.disconnect();
    return { mostRows, atEnd: isAtEnd() };
  });

  expect(result.atEnd).toBe(true);
  expect(result.mostRows).toBeGreaterThan(20);
  expect(result.mostRows).toBeLessThan(60);

  // The seed deletes 25 of its 10,000 variants.
  await expect(status(page)).toHaveText("9,975 rows");
  await expect(grid(page)).toHaveAttribute("aria-rowcount", "9976");
  await expect(page.locator("tr[aria-rowindex='9976']")).toBeVisible();
});

test("sorting by a header orders the whole list and stays in the address", async ({
  page,
}) => {
  await openGrid(page);
  await scroller(page).evaluate((element) => element.scrollTo(0, 2000));

  await sortBy(page, "Available", "ascending");
  expect(await scroller(page).evaluate((element) => element.scrollTop)).toBe(0);
  const lowest = numbers(await columnTexts(page, 3));
  expect(lowest[0]).toBeLessThan(0);
  expect(lowest).toEqual(lowest.toSorted((a, b) => a - b));
  await expect(page.getByText("Out of stock").first()).toBeVisible();

  await sortBy(page, "Available", "descending");
  const highest = numbers(await columnTexts(page, 3));
  expect(highest[0]).toBeGreaterThan(1000);
  expect(highest).toEqual(highest.toSorted((a, b) => b - a));

  await page.reload();
  await expect(header(page, "Available")).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await expect
    .poll(async () => numbers(await columnTexts(page, 3))[0])
    .toBe(highest[0]);

  await page.goBack();
  await expect(header(page, "Available")).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
});

test("search and the quantity filter narrow the list and can be cleared", async ({
  page,
}) => {
  await openGrid(page);

  await page.getByLabel("Search").pressSequentially("linen shirt");
  await expect(status(page)).toHaveText("64 rows");
  expect(
    (await columnTexts(page, 1)).every((text) => text.includes("Linen Shirt")),
  ).toBe(true);

  const quantity = page.getByLabel("Available at or below");
  await quantity.fill("1.5");
  await expect(page.getByText("Enter a whole number.")).toBeVisible();
  await quantity.fill("5");
  await expect(page).toHaveURL(/search=linen\+shirt&maxQuantity=5/);
  await expect(status(page)).not.toHaveText("64 rows");
  await expect(grid(page)).toHaveAttribute("aria-busy", "false");
  const available = numbers(await columnTexts(page, 3));
  expect(available.length).toBeGreaterThan(0);
  expect(Math.max(...available)).toBeLessThanOrEqual(5);

  await page.reload();
  await expect(page.getByLabel("Search")).toHaveValue("linen shirt");
  await expect(quantity).toHaveValue("5");

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(status(page)).toHaveText("200 rows loaded. Scroll for more.");
  await expect(page.getByLabel("Search")).toHaveValue("");
  await expect(page.getByLabel("Search")).toBeFocused();
  await expect(quantity).toHaveValue("");
});

test("a search without results says so", async ({ page }) => {
  await openGrid(page);
  await page.getByLabel("Search").fill("no such product");

  await expect(
    page.getByRole("heading", { name: "No stock matches these filters" }),
  ).toBeVisible();
  await expect(status(page)).toHaveText("0 rows");
});

test("a new search does not reuse the empty result of the last one", async ({
  page,
}) => {
  await page.goto("/?search=no+such+product");
  const noMatch = page.getByRole("heading", {
    name: "No stock matches these filters",
  });
  await expect(noMatch).toBeVisible();

  const release = await holdStockRequests(page);
  await page.getByLabel("Search").fill("still no such product");
  await expect(status(page)).toHaveText("Loading stock...");
  await expect(noMatch).toBeHidden();
  release();
  await expect(noMatch).toBeVisible();
});

test("clearing an empty search does not say that nothing is imported", async ({
  page,
}) => {
  // Opened with the search, so the browser has not loaded the unfiltered list yet.
  await page.goto("/?search=no+such+product");
  await expect(status(page)).toHaveText("0 rows");

  const release = await holdStockRequests(page);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/search=/);
  await expect(status(page)).toHaveText("Loading stock...");
  await expect(page.getByText("No stock imported yet")).toBeHidden();
  release();
  await expect(status(page)).toHaveText("200 rows loaded. Scroll for more.");
});

test("one status element announces the count, the update and an empty list", async ({
  page,
}) => {
  await openGrid(page);
  const original = await status(page).elementHandle();
  const isOriginal = () =>
    status(page).evaluate((element, first) => element === first, original);

  const release = await holdStockRequests(page);
  await page.getByLabel("Search").fill("linen shirt");
  await expect(status(page)).toHaveText("Updating...");
  release();
  await expect(status(page)).toHaveText("64 rows");
  expect(await isOriginal()).toBe(true);

  await page.getByLabel("Search").fill("no such product");
  await expect(status(page)).toHaveText("0 rows");
  expect(await isOriginal()).toBe(true);
});

test("typing goes on while the last search is applied", async ({ page }) => {
  await openGrid(page);
  const search = page.getByLabel("Search");

  const applied = page.waitForResponse(/search=linen$/);
  await search.pressSequentially("linen ");
  await expect(page).toHaveURL(/search=linen$/);
  await applied;
  await search.pressSequentially("shirt");

  await expect(search).toHaveValue("linen shirt");
  await expect(page).toHaveURL(/search=linen\+shirt$/);
  await expect(search).toHaveValue("linen shirt");
});

test("an empty list without filters says nothing is imported yet", async ({
  page,
}) => {
  await openGrid(page);
  const empty: StockPage = { rows: [], nextCursor: null };
  await page.route("**/api/stock?*", (route) => route.fulfill({ json: empty }));
  await header(page, "SKU").getByRole("button").click();

  await expect(
    page.getByRole("heading", { name: "No stock imported yet" }),
  ).toBeVisible();
});

test("the location picker loads the quantities of that location", async ({
  page,
}) => {
  await openGrid(page);
  const location = page.getByLabel("Location");
  await expect(location.locator("option:checked")).toHaveText("City shop");
  const before = await columnTexts(page, 3);

  await location.selectOption("Main warehouse");
  await expect.poll(() => columnTexts(page, 3)).not.toEqual(before);

  await page.reload();
  await expect(location.locator("option:checked")).toHaveText("Main warehouse");
});

test("an unknown location asks for another one", async ({ page }) => {
  await page.goto("/?location=gone");
  await expect(
    page.getByRole("heading", { name: "This location is not available" }),
  ).toBeVisible();

  await page.getByLabel("Location").selectOption("City shop");
  await expect(grid(page)).toBeVisible();
});

test("the SKU column stays in place while the grid scrolls sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await openGrid(page);
  const cells = [
    header(page, "SKU"),
    page.getByRole("rowheader").first(),
    header(page, "Product"),
  ];
  const lefts = () =>
    Promise.all(
      cells.map((cell) =>
        cell.evaluate((element) => element.getBoundingClientRect().left),
      ),
    );
  const [skuHeader, sku, product] = await lefts();

  await scroller(page).evaluate((element) => element.scrollBy({ left: 200 }));

  await expect.poll(lefts).toEqual([skuHeader, sku, product - 200]);
});

test("column widths change by keyboard and mouse and survive a reload", async ({
  page,
}) => {
  await openGrid(page);
  const width = async (name: string) =>
    (await header(page, name).boundingBox())?.width;
  const handle = (name: string) =>
    page.getByRole("separator", { name: `${name} column width` });

  await handle("SKU").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(handle("SKU")).toHaveAttribute("aria-valuenow", "250");

  const box = await handle("Variant").boundingBox();
  if (!box) throw new Error("The resize handle is not visible.");
  await page.mouse.move(box.x + 4, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 44, box.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect(handle("Variant")).toHaveAttribute("aria-valuenow", "220");

  await page.reload();
  await expect.poll(() => width("SKU")).toBe(250);
  await expect.poll(() => width("Variant")).toBe(220);
});

test("a broken stored width falls back to the default widths", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("stockdesk:stock-column-widths", "{broken"),
  );
  await openGrid(page);

  await expect(
    page.getByRole("separator", { name: "SKU column width" }),
  ).toHaveAttribute("aria-valuenow", "230");
});

test("the keyboard moves between cells, also past the loaded screen", async ({
  page,
}) => {
  await openGrid(page);
  await page.getByRole("rowheader").first().click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("gridcell").first()).toBeFocused();

  await page.keyboard.press("Control+End");
  await expect(
    page.locator(`tr[aria-rowindex='${STOCK_PAGE_SIZE + 1}'] > :last-child`),
  ).toBeFocused();

  // The first cell leaves the page while it is focused, and the arrow key still works.
  await page.keyboard.press("Control+Home");
  await scroller(page).evaluate((element) => element.scrollTo(0, 3000));
  await expect(page.locator("tr[aria-rowindex='90']")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.locator("tr[aria-rowindex='3']").getByRole("rowheader"),
  ).toBeFocused();
});

test("an API error offers a retry that loads the list", async ({ page }) => {
  await openGrid(page);
  await failStockRequests(page, 500, "INTERNAL_ERROR");
  await header(page, "Variant").getByRole("button").click();

  await expect(
    page.getByRole("heading", { name: "Could not load stock" }),
  ).toBeVisible({ timeout: 10_000 });

  await page.unroute("**/api/stock?*");
  await page.getByRole("button", { name: "Try again" }).press("Enter");
  await expect(status(page)).toHaveText("200 rows loaded. Scroll for more.");
  await expect(page.getByRole("region", { name: "Stock list" })).toBeFocused();
});

test("an error on a later page keeps the loaded rows and offers a retry", async ({
  page,
}) => {
  await openGrid(page);
  await failStockRequests(page, 500, "INTERNAL_ERROR");
  await scroller(page).evaluate((element) =>
    element.scrollTo(0, element.scrollHeight),
  );

  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 10_000 });
  await expect(status(page)).toHaveText("200 rows loaded. Scroll for more.");

  await page.unroute("**/api/stock?*");
  const release = await holdStockRequests(page);
  await retry.press("Enter");
  const loading = page.getByRole("button", { name: "Loading more rows..." });
  await expect(loading).toBeFocused();
  await expect(loading).toHaveAttribute("aria-disabled", "true");
  release();
  await expect(status(page)).toHaveText("400 rows loaded. Scroll for more.");
  await expect(
    page.getByRole("button", { name: "Load more rows" }),
  ).toBeFocused();
});

test("loading the last page keeps the focus at the end of the list", async ({
  page,
}) => {
  await openGrid(page);
  const lastPage: StockPage = { rows: [], nextCursor: null };
  await page.route("**/api/stock?*", (route) =>
    route.fulfill({ json: lastPage }),
  );
  // Focus without scrolling, because scrolling to the button would load the page first.
  const loadMore = page.getByRole("button", { name: "Load more rows" });
  await loadMore.evaluate((button) => button.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");

  await expect(status(page)).toHaveText("200 rows");
  const focused = page.locator(":focus");
  await expect(focused).toHaveText("End of list. 200 rows.");
});

test("a refused cursor loads the list again from the start", async ({
  page,
}) => {
  await openGrid(page);
  await failStockRequests(page, 400, "INVALID_CURSOR");
  await scroller(page).evaluate((element) =>
    element.scrollTo(0, element.scrollHeight),
  );
  const loadAgain = page.getByRole("button", { name: "Load again" });
  await expect(loadAgain).toBeVisible();

  await page.unroute("**/api/stock?*");
  const request = page.waitForRequest("**/api/stock?*");
  await loadAgain.press("Enter");
  expect((await request).url()).not.toContain("cursor=");
  await expect(loadAgain).toBeHidden();
  await expect(page.getByRole("region", { name: "Stock list" })).toBeFocused();
  await expect(status(page)).toHaveText(/rows loaded/);
});

test("an ended session asks to sign in again", async ({ page, context }) => {
  await openGrid(page);
  await context.clearCookies();
  await header(page, "SKU").getByRole("button").click();

  await expect(
    page.getByRole("heading", { name: "Your session has ended" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/sign-in");
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the grid redirects to the sign-in page", async ({ page }) => {
    await page.goto("/?search=linen");
    await expect(page).toHaveURL("/sign-in");
  });
});
