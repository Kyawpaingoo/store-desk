import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/client";
import { seedGrid } from "./seed-grid";
import { GRID_DATABASE, gridDatabaseUrl } from "./target";

const prismaCli = createRequire(import.meta.url).resolve(
  "prisma/build/index.js",
);

async function main() {
  const url = gridDatabaseUrl(process.env);

  // `migrate deploy` creates the database when it does not exist.
  execFileSync("node", [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DIRECT_URL: url },
    stdio: ["ignore", "ignore", "inherit"],
  });

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  try {
    const counts = await seedGrid(prisma);
    console.log(
      `Wrote ${counts.variants} generated variants, ${counts.locations} locations and ` +
        `${counts.stockLevels} stock levels to ${GRID_DATABASE}. None of it comes from or goes to Shopify.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
