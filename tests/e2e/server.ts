import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { gridDatabaseUrl } from "@/db/seed/target";
import { startTestDatabase } from "../support/database";
import { testEnv } from "../support/test-env";
import { manager, staff } from "./users";

if (!existsSync(".next/BUILD_ID")) {
  throw new Error("Run `bun run build` before the end-to-end tests.");
}

const appUrl = process.env.E2E_BASE_URL;
if (!appUrl) throw new Error("E2E_BASE_URL is not set.");

const database = await startTestDatabase();
const gridUrl = gridDatabaseUrl({ DIRECT_URL: database.url });
execFileSync("bun", ["src/db/seed/run-grid.ts"], {
  env: { ...process.env, DIRECT_URL: gridUrl },
  stdio: "inherit",
});
const env = testEnv(gridUrl, appUrl);
Object.assign(process.env, env);

const { createUser } = await import("@/lib/create-user");
const { prisma } = await import("@/db/client");
await createUser(staff);
await createUser(manager);
await prisma.$disconnect();

const server = spawn(
  "node",
  ["node_modules/next/dist/bin/next", "start", "--port", new URL(appUrl).port],
  { env: { ...process.env, NODE_ENV: "production" }, stdio: "inherit" },
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}

server.on("exit", (code) => {
  void database.stop().finally(() => process.exit(code ?? 0));
});
