import { test as base, expect, type PlaywrightWorkerArgs } from "@playwright/test";
import { manager, secondManager, staff } from "./users";

type StorageState = Awaited<
  ReturnType<import("@playwright/test").APIRequestContext["storageState"]>
>;

interface Sessions {
  staffSession: StorageState;
  managerSession: StorageState;
  secondManagerSession: StorageState;
}

// Sign-in allows 3 attempts in 10 seconds, so the tests of a worker share one session per user.
export const test = base.extend<object, Sessions>({
  staffSession: [
    async ({ playwright }, provide, workerInfo) => {
      await provide(await signIn(playwright, workerInfo.project.use.baseURL, staff));
    },
    { scope: "worker" },
  ],
  managerSession: [
    async ({ playwright }, provide, workerInfo) => {
      await provide(
        await signIn(playwright, workerInfo.project.use.baseURL, manager),
      );
    },
    { scope: "worker" },
  ],
  secondManagerSession: [
    async ({ playwright }, provide, workerInfo) => {
      await provide(
        await signIn(playwright, workerInfo.project.use.baseURL, secondManager),
      );
    },
    { scope: "worker" },
  ],
  storageState: ({ staffSession }, provide) => provide(staffSession),
});

export const managerTest = test.extend({
  storageState: ({ managerSession }, provide) => provide(managerSession),
});

async function signIn(
  playwright: PlaywrightWorkerArgs["playwright"],
  baseURL: string | undefined,
  { email, password }: { email: string; password: string },
): Promise<StorageState> {
  const request = await playwright.request.newContext({ baseURL });
  // Every failed test starts a new worker, and a few in a row reach the limit.
  await expect(async () => {
    const response = await request.post("/api/auth/sign-in/email", {
      headers: { origin: baseURL ?? "" },
      data: { email, password },
    });
    expect(response.status()).toBe(200);
  }).toPass({ intervals: [5_000], timeout: 25_000 });
  const state = await request.storageState();
  await request.dispose();
  return state;
}

export { expect };
