import { connection } from "next/server";
import { prisma } from "@/db/client";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { handleRoute } from "@/lib/route";

export const GET = handleRoute(async () => {
  await connection();

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    logger.error("Health check failed", { error });
    throw new AppError(503, "UNAVAILABLE", "The service is unavailable.");
  }

  return Response.json(
    { status: "ok" },
    { headers: { "Cache-Control": "no-store" } },
  );
});
