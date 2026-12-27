import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "@/lib/env";
import { PrismaClient } from "./generated/client";

function createClient() {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
    }),
  });
}

const store = globalThis as { prisma?: ReturnType<typeof createClient> };

export const prisma = store.prisma ?? createClient();

// Hot reload evaluates this module again and would otherwise open a new pool each time.
if (process.env.NODE_ENV !== "production") store.prisma = prisma;
