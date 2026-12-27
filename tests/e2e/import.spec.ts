import type { Page, Route } from "@playwright/test";
import { STOCK_PAGE_SIZE, type StockPage } from "@/modules/stock/stock-query";
import type { SyncProgress } from "@/modules/sync/sync-progress";
import { expect, managerTest as test, test as staffTest } from "./session";

const RETRY_MS = 15_000;

const running: SyncProgress = {
  id: "0b8f6c1e-3d0a-4b7e-9f57-5a5f2f1f0c01",
  type: "import",
  status: "running",
  phase: "starting",
  startedAt: "2026-12-27T10:00:00.000Z",
  finishedAt: null,
  startedBy: "Mia Manager",
  rowsRead: 0,
  rowCount: null,
  rowsChanged: 0,
  message: null,
};
const saving = { ...running, phase: "saving", rowsRead: 500, rowCount: 2000 } as const;
const succeeded: SyncProgress = {
  ...saving,
  status: "succeeded",
  phase: null,
  finishedAt: "2026-12-27T10:05:00.000Z",
  rowsRead: 2000,
  rowsChanged: 1234,
};
const failed: SyncProgress = {
  ...succeeded,
  status: "failed",
  rowsRead: 500,
  rowsChanged: 20,
  message: "The export was cancelled in Shopify. Start a new import.",
};

const importSection = (page: Page) =>
  page.getByRole("region", { name: "Import from Shopify" });
const announcement = (page: Page) => importSection(page).getByRole("status");
const importButton = (page: Page) =>
  importSection(page).getByRole("button", { name: "Import from Shopify" });
const progressBar = (page: Page) =>
  page.getByRole("progressbar", { name: "Import progress" });

const fail = (route: Route, status: number, code: string) =>
  route.fulfill({
    status,
    json: { error: { code, message: "", fields: {} } },
  });

/** Answers the sync requests of one page. Every process call waits for the test to answer it. */
async function fakeSync(page: Page, latest: SyncProgress | null) {
  const calls: Route[] = [];
  const sync = {
    latest,
    starts: 0,
    calls,
    failLatest: null as null | { status: number; code: string },
    async nextCall(count: number) {
      await expect.poll(() => calls.length).toBe(count);
      return calls[count - 1];
    },
    answer(route: Route, run: SyncProgress, nextRequestInSeconds: number | null) {
      sync.latest = run;
      return route.fulfill({ json: { run, nextRequestInSeconds } });
    },
  };

  await page.route("**/api/sync/import", (route) => {
    if (route.request().method() === "GET") {
      return sync.failLatest
        ? fail(route, sync.failLatest.status, sync.failLatest.code)
        : route.fulfill({ json: { run: sync.latest } });
    }
    sync.starts += 1;
    sync.latest = { ...running, id: crypto.randomUUID(), startedAt: new Date().toISOString() };
    return route.fulfill({ status: 201, json: { run: sync.latest } });
  });
  await page.route("**/api/sync/runs/*/process", (route) => {
    calls.push(route);
  });
  return sync;
}

staffTest("staff have no Settings link and are refused", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));

  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { name: "Settings are for managers only" }),
  ).toBeVisible();
  await expect(page.getByText("Signed in as Sam Staff (staff)")).toBeAttached();
  await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /import/i })).toHaveCount(0);
  expect(requests.filter((url) => url.includes("/api/sync"))).toEqual([]);
});

test("the first import runs from the start to success", async ({ page }) => {
  const sync = await fakeSync(page, null);
  await page.goto("/");
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText("No import has run yet.")).toBeVisible();

  await importButton(page).press("Enter");
  const first = await sync.nextCall(1);
  await expect(announcement(page)).toHaveText(
    "Import running. Asking Shopify for the catalogue.",
  );
  await expect(progressBar(page)).not.toHaveAttribute("aria-valuenow", /./);
  const button = importSection(page).getByRole("button");
  await expect(button).toHaveText("Import in progress");
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(button).toBeFocused();

  const started = sync.latest as SyncProgress;
  const message = "Shopify is busy with other exports.";
  await sync.answer(first, { ...started, message }, 1);
  await expect(importSection(page).getByText(message, { exact: true })).toBeVisible();

  const second = await sync.nextCall(2);
  const { id, startedAt } = started;
  // The process call is still open, so this progress comes from polling.
  sync.latest = { ...saving, id, startedAt };
  await expect(progressBar(page)).toHaveAttribute(
    "aria-valuetext",
    "500 of 2,000 rows",
  );
  await expect(page.getByText("500 of 2,000 rows", { exact: true })).toBeVisible();
  await expect(announcement(page)).toHaveText(
    "Import running. Saving products and stock levels.",
  );

  await sync.answer(second, { ...succeeded, id, startedAt }, null);
  await expect(announcement(page)).toHaveText(
    "The last import succeeded. 1,234 rows changed.",
  );
  await expect(page.getByText("Succeeded", { exact: true })).toBeVisible();
  await expect(importButton(page)).toBeFocused();
  await expect(importButton(page)).toHaveAttribute("aria-disabled", "false");
  expect(sync.starts).toBe(1);
  expect(sync.calls).toHaveLength(2);
});

test("a running import continues when the page opens, with one call at a time", async ({
  page,
}) => {
  const sync = await fakeSync(page, saving);
  await page.goto("/settings");
  const first = await sync.nextCall(1);

  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Stock" })).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(progressBar(page)).toBeVisible();

  await sync.answer(first, { ...saving, rowsRead: 900 }, 0);
  const second = await sync.nextCall(2);
  await expect(progressBar(page)).toHaveAttribute("aria-valuenow", "900");

  sync.latest = saving;
  await page.waitForResponse("**/api/sync/import");
  await page.waitForResponse("**/api/sync/import");
  await expect(progressBar(page)).toHaveAttribute("aria-valuenow", "900");

  await sync.answer(second, { ...saving, rowsRead: 1000 }, 60);
  await expect(progressBar(page)).toHaveAttribute("aria-valuenow", "1000");
  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Stock" })).toBeVisible();
  expect(sync.calls).toHaveLength(2);
});

test("leaving Settings stops the calls", async ({ page }) => {
  await page.clock.install();
  const sync = await fakeSync(page, saving);
  await page.goto("/settings");
  await sync.answer(await sync.nextCall(1), saving, 5);
  await expect(progressBar(page)).toBeVisible();

  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Stock" })).toBeVisible();
  await page.clock.runFor(60_000);
  expect(sync.calls).toHaveLength(1);
});

test("a failed import says why and can be started again", async ({ page }) => {
  const sync = await fakeSync(page, saving);
  await page.goto("/settings");
  await sync.answer(await sync.nextCall(1), failed, null);

  await expect(
    importSection(page).getByText(failed.message ?? "", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Failed", { exact: true })).toBeVisible();

  await importSection(page)
    .getByRole("button", { name: "Start a new import" })
    .click();
  await sync.nextCall(2);
  await expect(progressBar(page)).toBeVisible();
  expect(sync.starts).toBe(1);
});

for (const [name, breakCall] of [
  ["a network error", (route: Route) => route.abort()],
  ["a 500 answer", (route: Route) => fail(route, 500, "INTERNAL_ERROR")],
  ["a 504 page", (route: Route) => route.fulfill({ status: 504, body: "Timeout" })],
] as const) {
  test(`${name} is retried after 15 seconds`, async ({ page }) => {
    await page.clock.install();
    const sync = await fakeSync(page, saving);
    await page.goto("/settings");
    await breakCall(await sync.nextCall(1));

    await expect(announcement(page)).toContainText("is trying again");
    await page.clock.runFor(RETRY_MS - 5_000);
    expect(sync.calls).toHaveLength(1);
    await page.clock.runFor(5_000);
    await sync.answer(await sync.nextCall(2), succeeded, null);
    await expect(announcement(page)).toHaveText(/succeeded/);
  });
}

test("a double click starts one import", async ({ page }) => {
  const sync = await fakeSync(page, null);
  await page.goto("/settings");
  await importButton(page).dblclick();

  await sync.nextCall(1);
  await expect(progressBar(page)).toBeVisible();
  expect(sync.starts).toBe(1);
});

test("an ended session stops the import and offers sign-in", async ({
  page,
}) => {
  await page.clock.install();
  const sync = await fakeSync(page, saving);
  await page.goto("/settings");
  const call = await sync.nextCall(1);
  sync.failLatest = { status: 401, code: "UNAUTHENTICATED" };
  await fail(call, 401, "UNAUTHENTICATED");

  await expect(importSection(page).getByRole("alert")).toContainText("Your session has ended");
  await page.clock.runFor(60_000);
  expect(sync.calls).toHaveLength(1);
  await expect(
    importSection(page).getByRole("button", { name: "Sign in" }),
  ).toBeVisible();
});

for (const [status, code, title] of [
  [403, "FORBIDDEN", "Only managers can import"],
  [404, "SYNC_RUN_NOT_FOUND", "This import no longer exists"],
  [503, "SHOPIFY_NOT_CONNECTED", "Shopify is not set up"],
] as const) {
  test(`${code} stops the calls`, async ({ page }) => {
    await page.clock.install();
    const sync = await fakeSync(page, saving);
    await page.goto("/settings");
    await fail(await sync.nextCall(1), status, code);

    await expect(importSection(page).getByRole("alert")).toContainText(title);
    await page.clock.runFor(60_000);
    expect(sync.calls).toHaveLength(1);
  });
}

test("a stopped import can be tried again by hand", async ({ page }) => {
  const sync = await fakeSync(page, saving);
  await page.goto("/settings");
  await fail(await sync.nextCall(1), 503, "SHOPIFY_NOT_CONNECTED");

  await page.getByRole("button", { name: "Try again" }).press("Enter");
  const second = await sync.nextCall(2);
  await expect(importSection(page).getByRole("alert")).toHaveCount(0);
  await expect(importSection(page)).toBeFocused();
  await sync.answer(second, succeeded, null);
  await expect(announcement(page)).toHaveText(/succeeded/);
});

test("the last import that cannot be loaded offers a retry", async ({
  page,
}) => {
  const sync = await fakeSync(page, succeeded);
  sync.failLatest = { status: 500, code: "INTERNAL_ERROR" };
  await page.goto("/settings");
  await expect(importSection(page).getByRole("alert")).toContainText(
    "Could not load the last import",
    { timeout: 10_000 },
  );

  sync.failLatest = null;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(announcement(page)).toHaveText(/succeeded/);
});

test("without Shopify settings the server refuses to start", async ({
  page,
}) => {
  await page.goto("/settings");
  await expect(page.getByText("No import has run yet.")).toBeVisible();

  const answer = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await importButton(page).click();
  expect((await answer).status()).toBe(503);
  await expect(importSection(page).getByRole("alert")).toContainText("Shopify is not set up");
  await expect(importButton(page)).toHaveAttribute("aria-disabled", "false");
});

const oldStock: StockPage = {
  rows: [
    {
      variantId: "0b8f6c1e-3d0a-4b7e-9f57-5a5f2f1f0c02",
      sku: "OLD-ROW",
      productTitle: "Old product",
      variantTitle: "Default",
      tracked: true,
      available: 1,
      lastSyncedAt: null,
    },
  ],
  nextCursor: null,
};
const oldRow = (page: Page) => page.getByRole("rowheader", { name: "OLD-ROW" });

/** Shows a row in the grid that the database does not have. */
async function showOldStock(page: Page) {
  await page.route("**/api/stock?*", (route) =>
    route.fulfill({ json: oldStock }),
  );
  await page
    .getByRole("columnheader", { name: "SKU" })
    .getByRole("button")
    .click();
  await expect(oldRow(page)).toBeVisible();
  await page.unroute("**/api/stock?*");
}

async function expectNewStock(page: Page) {
  await expect(page.getByRole("status")).toHaveText(
    `${STOCK_PAGE_SIZE} rows loaded. Scroll for more.`,
  );
  await expect(oldRow(page)).toHaveCount(0);
}

test("the grid has no old rows when the user goes back after an import", async ({
  page,
}) => {
  const sync = await fakeSync(page, saving);
  await page.goto("/");
  await showOldStock(page);

  await page.getByRole("link", { name: "Settings" }).click();
  await sync.answer(await sync.nextCall(1), succeeded, null);
  await expect(announcement(page)).toHaveText(/succeeded/);

  await page.goBack();
  await expectNewStock(page);
});

test("the open grid reloads when the last call ends after leaving Settings", async ({
  page,
}) => {
  const sync = await fakeSync(page, saving);
  await page.goto("/settings");
  const call = await sync.nextCall(1);
  await expect(progressBar(page)).toBeVisible();
  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await showOldStock(page);

  await sync.answer(call, succeeded, null);
  await expectNewStock(page);
});
