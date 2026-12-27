import { test as base, expect } from "@playwright/test";
import { staff } from "./users";

type StorageState = Awaited<
  ReturnType<import("@playwright/test").APIRequestContext["storageState"]>
>;

// Sign-in allows 3 attempts in 10 seconds, so the tests of a worker share one session.
export const test = base.extend<object, { staffSession: StorageState }>({
  staffSession: [
    async ({ playwright }, provide, workerInfo) => {
      const { baseURL } = workerInfo.project.use;
      const request = await playwright.request.newContext({ baseURL });
      // Every failed test starts a new worker, and a few in a row reach the limit.
      await expect(async () => {
        const response = await request.post("/api/auth/sign-in/email", {
          headers: { origin: baseURL ?? "" },
          data: { email: staff.email, password: staff.password },
        });
        expect(response.status()).toBe(200);
      }).toPass({ intervals: [5_000], timeout: 25_000 });
      await provide(await request.storageState());
      await request.dispose();
    },
    { scope: "worker" },
  ],
  storageState: ({ staffSession }, provide) => provide(staffSession),
});

export { expect };
