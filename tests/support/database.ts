import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { PostgreSqlContainer } from "@testcontainers/postgresql";

const prismaCli = createRequire(import.meta.url).resolve(
  "prisma/build/index.js",
);

export async function startTestDatabase() {
  const container = await new PostgreSqlContainer("postgres:18-alpine").start();
  const url = container.getConnectionUri();

  execFileSync("node", [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    stdio: "pipe",
  });

  return { url, stop: () => container.stop() };
}
