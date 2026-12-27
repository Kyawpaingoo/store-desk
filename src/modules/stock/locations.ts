import "server-only";
import { prisma } from "@/db/client";
import type { StockLocation } from "./stock-query";

const MAX_LOCATIONS = 1000;

export function listActiveLocations(): Promise<StockLocation[]> {
  return prisma.location.findMany({
    where: { active: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: MAX_LOCATIONS,
    select: { id: true, name: true },
  });
}
