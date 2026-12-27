import type { FakeFault } from "../support/fake-shopify";

export const FAKE_STORE_URL = "http://localhost:3101";

/** What a test can send to /test. */
export interface StoreCommand {
  change?: { inventoryItemId: string; locationId: string; available: number };
  failNextWrite?: FakeFault;
}
