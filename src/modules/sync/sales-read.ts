import "server-only";
import { prisma } from "@/db/client";
import { firstDayOfWindow } from "./sales-window";
import type { SalesStatus } from "./sales-status";

export async function getSalesStatus(): Promise<SalesStatus> {
  const newestFirst = [{ startedAt: "desc" as const }, { id: "desc" as const }];
  const [success, latest] = await Promise.all([
    prisma.syncRun.findFirst({
      where: { type: "sales", status: "succeeded" },
      orderBy: newestFirst,
      select: { finishedAt: true, snapshotAt: true },
    }),
    prisma.syncRun.findFirst({
      where: { type: "sales", status: { in: ["succeeded", "failed"] } },
      orderBy: newestFirst,
      select: { status: true, finishedAt: true, error: true },
    }),
  ]);

  const lastDay = success?.snapshotAt?.toISOString().slice(0, 10);
  return {
    lastSuccess:
      success?.finishedAt && lastDay
        ? {
            finishedAt: success.finishedAt.toISOString(),
            firstDay: firstDayOfWindow(lastDay),
            lastDay,
          }
        : null,
    lastFailure:
      latest?.status === "failed" && latest.finishedAt && latest.error
        ? {
            finishedAt: latest.finishedAt.toISOString(),
            message: latest.error,
          }
        : null,
  };
}
