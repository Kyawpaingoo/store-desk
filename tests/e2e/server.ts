import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startTestDatabase } from "../support/database";
import { testEnv } from "../support/test-env";
import { startFakeStore } from "./fake-store";
import { generateOrders, generateStock } from "./stock-data";
import { manager, secondManager, staff } from "./users";

if (!existsSync(".next/BUILD_ID")) {
  throw new Error("Run `bun run build` before the end-to-end tests.");
}

const appUrl = process.env.E2E_BASE_URL;
if (!appUrl) throw new Error("E2E_BASE_URL is not set.");

const database = await startTestDatabase();
Object.assign(process.env, testEnv(database.url, appUrl));

const { createUser } = await import("@/lib/create-user");
const { prisma } = await import("@/db/client");
await createUser(staff);
await createUser(manager);
await createUser(secondManager);
const { locations, variants, stockLevels } = generateStock();
await prisma.location.createMany({ data: locations });
await prisma.variant.createMany({ data: variants });
await prisma.stockLevel.createMany({ data: stockLevels });
await prisma.$disconnect();

const store = startFakeStore({
  locations,
  variants,
  stockLevels,
  orders: generateOrders(variants),
});

const server = spawn(
  "node",
  ["node_modules/next/dist/bin/next", "start", "--port", new URL(appUrl).port],
  {
    env: {
      ...process.env,
      ...store.env,
      NODE_ENV: "production",
      // The app itself has no switch for a fake store, so a deployment cannot turn one on.
      NODE_OPTIONS: "--import ./tests/e2e/redirect-shopify.mjs",
    },
    stdio: "inherit",
  },
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}

server.on("exit", (code) => {
  void database.stop().finally(() => process.exit(code ?? 0));
});
