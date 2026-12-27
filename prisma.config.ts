import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "prisma/config";

if (existsSync(".env.local")) loadEnvFile(".env.local");

export default defineConfig({
  schema: "src/db/schema.prisma",
  migrations: {
    path: "src/db/migrations",
    seed: "bun src/db/seed/run-grid.ts",
  },
  // `prisma generate` runs in places that have no database, so a missing URL must not fail here.
  datasource: { url: process.env.DIRECT_URL ?? "" },
});
