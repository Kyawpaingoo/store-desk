import { expect, test, type Page } from "@playwright/test";
import { manager } from "./users";

async function submitSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("a manager signs in and out", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL("/sign-in");

  await submitSignIn(page, manager.email, "not the password");
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(manager.email);

  await submitSignIn(page, manager.email, manager.password);
  await expect(page).toHaveURL("/");
  await expect(page.getByText("Signed in as Mia Manager (manager)")).toBeVisible();

  await page.route("**/api/auth/sign-out", (route) => route.abort());
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Could not sign out. Try again.")).toBeVisible();
  await page.unroute("**/api/auth/sign-out");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");

  await page.goto("/");
  await expect(page).toHaveURL("/sign-in");
});

test("a network failure during sign-in shows a message", async ({ page }) => {
  await page.route("**/api/auth/sign-in/email", (route) => route.abort());
  await page.goto("/sign-in");

  await submitSignIn(page, manager.email, manager.password);

  await expect(page.getByText("Could not sign in. Try again.")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(manager.email);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
});

test("signing in at another address points to the right one", async ({
  page,
  baseURL,
}) => {
  await page.goto(`${baseURL?.replace("localhost", "127.0.0.1")}/sign-in`);
  await submitSignIn(page, manager.email, manager.password);

  await expect(page.getByText("You cannot sign in at this address.")).toBeVisible();
  // The address comes from the build, so its port can differ from this server's.
  await expect(
    page.getByRole("link", { name: /^http:\/\/localhost:\d+$/ }),
  ).toHaveAttribute("href", /\/sign-in$/);
});

test("the session cannot be read over HTTP", async ({ request }) => {
  const response = await request.get("/api/auth/get-session");

  expect(response.status()).toBe(405);
});

test("a made-up session cookie does not open a signed-in page", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: "better-auth.session_token", value: "made.up", url: baseURL },
  ]);

  await page.goto("/");

  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByText("Signed in as")).toHaveCount(0);
});
