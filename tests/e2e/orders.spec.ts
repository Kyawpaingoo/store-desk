import { randomUUID } from "node:crypto";
import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { expect, test } from "./session";
import { generateStock } from "./stock-data";
import { manager as managerUser, staff as staffUser } from "./users";

// Product 6 of the generated stock.
const variant = generateStock().variants[96];
// A failed test starts a new worker, which needs a name that is not used yet.
const SUPPLIER = `Weaver ${Date.now()}`;

let manager: APIRequestContext;
let supplierId: string;

async function post<Answer>(request: APIRequestContext, path: string, data: unknown) {
  const response = await request.post(path, { data });
  expect(response.ok(), `${path} gave ${response.status()}`).toBe(true);
  return (await response.json()) as Answer;
}

test.beforeAll(async ({ playwright, managerSession }, { project }) => {
  const baseURL = project.use.baseURL ?? "";
  manager = await playwright.request.newContext({
    baseURL,
    storageState: managerSession,
    extraHTTPHeaders: { origin: baseURL },
  });
  const supplier = await post<{ id: string }>(manager, "/api/suppliers", {
    name: SUPPLIER,
    email: null,
    currency: "USD",
    leadTimeDays: 14,
  });
  supplierId = supplier.id;
  await post(manager, `/api/suppliers/${supplierId}/items`, {
    variantId: variant.id,
    unitCost: "4.35",
    cartonSize: 24,
    minimumOrder: 0,
    preferred: true,
  });
});

test.afterAll(() => manager.dispose());

/** Creates a submitted order as the user of `request` and opens it. */
async function openSubmitted(page: Page, request: APIRequestContext) {
  const { orders } = await post<{ orders: { id: string; number: string }[] }>(
    request,
    "/api/purchase-orders",
    {
      clientRequestId: randomUUID(),
      lines: [{ variantId: variant.id, supplierId, quantity: 48 }],
    },
  );
  const [order] = orders;
  await post(request, `/api/purchase-orders/${order.id}/submit`, { version: 1 });
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole("heading", { level: 1, name: order.number })).toBeVisible();
  return order;
}

type Session = Awaited<ReturnType<APIRequestContext["storageState"]>>;

async function openAs(browser: Browser, storageState: Session, path = "/") {
  const context = await browser.newContext({ storageState });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

const NOBODY: Session = { cookies: [], origins: [] };

/** Opens the dialog of a button and presses the button of the same or another name in it. */
async function confirm(page: Page, label: string, confirmLabel = label) {
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: confirmLabel }).click();
}

const status = (page: Page, text: string) =>
  page.getByRole("main").getByText(text, { exact: true });
const bell = (page: Page) => page.getByRole("button", { name: /^Notifications/ });
const address = (page: Page) => page.getByLabel("Address for the supplier");

async function createLink(page: Page, label: string) {
  await confirm(page, label, "Create link");
  await expect(address(page)).toBeFocused();
  return address(page).inputValue();
}

async function follow(page: Page, text: string) {
  await bell(page).click();
  const link = page.getByRole("dialog").getByRole("link").filter({ hasText: text });
  await expect(link).toContainText("New");
  await link.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("from a draft of staff to the answer of the supplier", async ({
  page,
  browser,
  managerSession,
}) => {
  test.setTimeout(120_000);
  await page.goto("/reorder");
  await page.getByLabel("Search").fill(variant.sku);
  await page.getByLabel(`Quantity of ${variant.sku}`).fill("120");
  await page.getByLabel(`Select ${variant.sku}`).check();
  await page.getByRole("button", { name: "Create orders" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create 1 order" }).click();
  await page.getByRole("region", { name: "Created orders" }).getByRole("link").click();
  const heading = page.getByRole("heading", { level: 1, name: /^PO-/ });
  const number = await heading.innerText();
  await confirm(page, "Submit order");
  await expect(status(page, "A manager must approve this order.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);

  const approver = await openAs(browser, managerSession);
  await follow(approver, `${staffUser.name} submitted ${number} for approval`);
  await expect(approver.getByRole("heading", { level: 1, name: number })).toBeVisible();
  await confirm(approver, "Approve", "Approve order");
  await expect(status(approver, "Approved")).toBeVisible();
  await expect(approver.getByRole("heading", { level: 1, name: number })).toBeFocused();
  const url = await createLink(approver, "Create supplier link");
  await expect(status(approver, "Sent")).toBeVisible();

  const supplier = await openAs(browser, NOBODY, url);
  const token = new URL(url).hash.slice(1);
  const requested: string[] = [];
  supplier.on("request", (request) => requested.push(request.url()));
  await expect(supplier.getByRole("heading", { level: 1 })).toHaveText(
    `Purchase order ${number}`,
  );
  await expect(supplier.getByRole("row").filter({ hasText: variant.sku })).toContainText("120");
  await expect(supplier.getByRole("navigation")).toHaveCount(0);
  await confirm(supplier, "Accept order");
  const answer = supplier.getByRole("region", { name: "Your answer" });
  await expect(answer).toContainText("Order accepted");
  await expect(answer).toBeFocused();
  expect(requested.length).toBeGreaterThan(0);
  expect(requested.join("\n")).not.toContain(token);
  expect(
    await supplier.evaluate(() => localStorage.length + sessionStorage.length),
  ).toBe(0);
  await supplier.reload();
  await expect(answer).toContainText("Order accepted");
  await expect(supplier.getByRole("button")).toHaveCount(0);

  // The page of the creator is still open. The next check brings the news without a reload.
  await expect(bell(page)).toHaveAccessibleName(/2 unread/, { timeout: 35_000 });
  await follow(page, `${SUPPLIER} accepted ${number}`);
  await expect(status(page, "Accepted")).toBeVisible();
  await expect(bell(page)).toHaveAccessibleName(/1 unread/);
  await bell(page).click();
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(bell(page)).toHaveAccessibleName("Notifications");
  await page.keyboard.press("Escape");

  await approver.reload();
  await confirm(approver, "Cancel link");
  await expect(approver.getByRole("region", { name: "Supplier link" })).toContainText("Cancelled");
  await expect(status(approver, "Accepted")).toBeVisible();
  await supplier.reload();
  await expect(supplier.getByRole("heading", { name: "This link does not work" })).toBeVisible();

  await page.reload();
  await confirm(page, "Mark received");
  await expect(status(page, "Received")).toBeVisible();

  await page.goto("/activity?by=supplier");
  const event = page.getByRole("row").filter({ hasText: number });
  await expect(event).toContainText("Order accepted");
  await expect(event).toContainText(SUPPLIER);
  await event.getByRole("link", { name: number }).click();
  await expect(heading).toHaveText(number);
});

test("a rejected order goes back to draft with the reason", async ({
  page,
  browser,
  baseURL,
  managerSession,
  staffSession,
  playwright,
}) => {
  const request = await playwright.request.newContext({
    baseURL,
    storageState: staffSession,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  const { id, number } = await openSubmitted(page, request);
  const approver = await openAs(browser, managerSession, `/orders/${id}`);

  await approver.getByRole("button", { name: "Reject" }).click();
  const dialog = approver.getByRole("alertdialog");
  await expect(dialog.getByLabel("Reason")).toBeFocused();
  await dialog.getByRole("button", { name: "Reject order" }).click();
  await expect(dialog).toContainText("Enter a reason.");
  await dialog.getByLabel("Reason").fill("Order full cartons only.");
  await dialog.getByRole("button", { name: "Reject order" }).click();
  await expect(status(approver, "Draft")).toBeVisible();

  await page.reload();
  const returned = page.getByRole("region", { name: "Rejected" });
  await expect(returned).toContainText(`Rejected by ${managerUser.name}`);
  await expect(returned).toContainText("Order full cartons only.");
  await confirm(page, "Submit order");
  await expect(status(page, "Submitted")).toBeVisible();
  await expect(returned).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Decisions" })).toContainText(
    "Order full cartons only.",
  );

  // The page of the manager is old now.
  const { version } = await post<{ version: number }>(
    manager,
    `/api/purchase-orders/${id}/approve`,
    { version: 4 },
  );
  expect(version).toBe(5);
  await approver.getByRole("button", { name: "Submit order" }).click();
  await dialog.getByRole("button", { name: "Submit order" }).click();
  await expect(dialog).toContainText("no longer a draft");
  await dialog.getByRole("button", { name: "Load the latest version" }).click();
  await expect(status(approver, "Approved")).toBeVisible();
  await expect(approver.getByRole("heading", { level: 1, name: number })).toBeFocused();
  await request.dispose();
});

test("a manager cannot approve an order of their own", async ({
  browser,
  managerSession,
  secondManagerSession,
}) => {
  const own = await openAs(browser, managerSession);
  const { id } = await openSubmitted(own, manager);
  await expect(own.getByText("Another manager must approve it.")).toBeVisible();
  await expect(own.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(own.getByRole("button", { name: "Reject" })).toHaveCount(0);

  const refused = await manager.post(`/api/purchase-orders/${id}/approve`, {
    data: { version: 2 },
  });
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toMatchObject({ error: { code: "OWN_ORDER" } });

  const other = await openAs(browser, secondManagerSession, `/orders/${id}`);
  await expect(other.getByRole("button", { name: "Approve" })).toBeVisible();
  await confirm(other, "Cancel order");
  await expect(status(other, "Cancelled")).toBeVisible();
});

test("a link changes nothing when it is opened and shows nothing when it is cancelled", async ({
  browser,
  managerSession,
  secondManagerSession,
}) => {
  const page = await openAs(browser, managerSession);
  const { id, number } = await openSubmitted(page, manager);
  const other = await openAs(browser, secondManagerSession, `/orders/${id}`);
  await confirm(other, "Approve", "Approve order");
  const oldUrl = await createLink(other, "Create supplier link");
  const url = await createLink(other, "Create new link");
  expect(url).not.toBe(oldUrl);

  const supplier = await openAs(browser, NOBODY, url);
  const invalid = supplier.getByRole("heading", { name: "This link does not work" });
  for (let opened = 1; opened <= 10; opened += 1) {
    await expect(supplier.getByRole("heading", { level: 1 })).toContainText(number);
    if (opened < 10) await supplier.reload();
  }
  await other.reload();
  await expect(status(other, "Sent")).toBeVisible();
  await expect(address(other)).toHaveCount(0);

  await supplier.goto(oldUrl);
  await expect(invalid).toBeVisible();
  await supplier.goto(url);
  await supplier.getByRole("button", { name: "Decline" }).click();
  await supplier.getByLabel("Reason").fill("Out of yarn");
  await confirm(other, "Cancel link");
  await expect(other.getByRole("region", { name: "Supplier link" })).toContainText("Cancelled");

  await supplier.getByRole("button", { name: "Decline order" }).click();
  await expect(invalid).toBeVisible();
  await expect(supplier.getByRole("main")).not.toContainText(number);
  await expect(supplier.getByRole("main")).not.toContainText(variant.sku);
});

test("only the page of the supplier link is public", async ({ browser, baseURL }) => {
  const page = await openAs(browser, NOBODY, "/suppliers");
  await expect(page).toHaveURL("/sign-in");

  const response = await page.goto("/supplier");
  expect(response?.url()).toBe(`${baseURL}/supplier`);
  expect(response?.headers()).toMatchObject({
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex",
  });
  await expect(page.getByRole("heading", { name: "This link does not work" })).toBeVisible();

  await page.route("**/api/supplier/order", (route) => route.abort());
  await page.goto("/supplier#not-a-token");
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  await page.unroute("**/api/supplier/order");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "This link does not work" })).toBeVisible();
});
