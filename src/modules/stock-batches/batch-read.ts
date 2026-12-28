import "server-only";
import { prisma } from "@/db/client";
import type { Role } from "@/db/generated/enums";
import { AppError } from "@/lib/errors";
import { describeLineProblem } from "./line-problem";
import {
  BATCH_MAX_LINES,
  type StockBatchSummary,
  type StockBatchView,
} from "./stock-batch";

export interface BatchUser {
  id: string;
  role: Role;
}

const LISTED_BATCHES = 50;

function mayProcess(user: BatchUser, createdById: string) {
  return user.role === "manager" || user.id === createdById;
}

export function batchNotFound() {
  return new AppError(404, "BATCH_NOT_FOUND", "This save does not exist.");
}

export async function getBatch(
  user: BatchUser,
  id: string,
): Promise<StockBatchView> {
  const batch = await prisma.stockBatch.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      createdById: true,
      createdBy: { select: { name: true } },
      lines: {
        take: BATCH_MAX_LINES,
        orderBy: [
          { variant: { productTitle: "asc" } },
          { variant: { sku: "asc" } },
          { location: { name: "asc" } },
          { id: "asc" },
        ],
        select: {
          id: true,
          fromQuantity: true,
          toQuantity: true,
          status: true,
          shopifyQuantity: true,
          errorCode: true,
          variant: {
            select: { sku: true, productTitle: true, variantTitle: true },
          },
          location: { select: { name: true } },
          resolvedByLine: {
            select: { batchId: true, toQuantity: true, status: true },
          },
        },
      },
    },
  });
  if (!batch) throw batchNotFound();

  const { createdAt, createdBy, createdById, lines, ...rest } = batch;
  return {
    ...rest,
    createdAt: createdAt.toISOString(),
    createdBy: createdBy.name,
    canProcess: mayProcess(user, createdById),
    lines: lines.map(
      ({ variant, location, errorCode, resolvedByLine, ...line }) => ({
        ...line,
        ...variant,
        locationName: location.name,
        problem: errorCode && describeLineProblem(errorCode),
        replacement: resolvedByLine,
      }),
    ),
  };
}

export async function requireBatchAccess(user: BatchUser, id: string) {
  const batch = await prisma.stockBatch.findUnique({
    where: { id },
    select: { createdById: true },
  });
  if (!batch) throw batchNotFound();
  if (!mayProcess(user, batch.createdById)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only the person who saved this, or a manager, can continue it.",
    );
  }
}

/** The newest saves first. */
export async function listBatches(): Promise<StockBatchSummary[]> {
  const batches = await prisma.stockBatch.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: LISTED_BATCHES,
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      createdBy: { select: { name: true } },
    },
  });
  const groups = await prisma.stockBatchLine.groupBy({
    by: ["batchId", "status"],
    where: { batchId: { in: batches.map(({ id }) => id) } },
    _count: true,
  });

  return batches.map(({ createdAt, createdBy, ...batch }) => ({
    ...batch,
    createdAt: createdAt.toISOString(),
    createdBy: createdBy.name,
    counts: Object.fromEntries(
      groups
        .filter(({ batchId }) => batchId === batch.id)
        .map(({ status, _count }) => [status, _count]),
    ),
  }));
}
