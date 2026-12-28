import "server-only";
import { prisma } from "@/db/client";
import { Prisma } from "@/db/generated/client";
import { AppError } from "@/lib/errors";
import { getBatch, type BatchUser } from "./batch-read";
import type { NewBatch } from "./new-batch";

interface BatchToInsert extends Omit<NewBatch, "lines"> {
  lines: (NewBatch["lines"][number] & { resolvesLineId?: string })[];
}

/** The same request ID always gives the same batch, however often it is sent. */
export async function createBatch(user: BatchUser, input: NewBatch) {
  const existingId = await findExisting(user, input.clientRequestId);
  if (existingId) {
    return { created: false, batch: await getBatch(user, existingId) };
  }

  await assertSavable(input.lines);
  try {
    const id = await prisma.$transaction((tx) => insertBatch(tx, user, input));
    return { created: true, batch: await getBatch(user, id) };
  } catch (error) {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== "P2002"
    ) {
      throw error;
    }
    const winnerId = await findExisting(user, input.clientRequestId);
    if (!winnerId) throw error;
    return { created: false, batch: await getBatch(user, winnerId) };
  }
}

async function findExisting(user: BatchUser, clientRequestId: string) {
  const batch = await prisma.stockBatch.findUnique({
    where: { clientRequestId },
    select: { id: true, createdById: true },
  });
  if (batch && batch.createdById !== user.id) {
    throw new AppError(
      409,
      "REQUEST_ID_USED",
      "Another user has already used this request ID.",
    );
  }
  return batch?.id ?? null;
}

export async function assertSavable(
  lines: Pick<NewBatch["lines"][number], "variantId" | "locationId">[],
) {
  const levels = await prisma.stockLevel.findMany({
    where: {
      variantId: { in: lines.map(({ variantId }) => variantId) },
      locationId: { in: lines.map(({ locationId }) => locationId) },
      variant: { tracked: true, deletedAt: null },
      location: { active: true },
    },
    select: { variantId: true, locationId: true },
  });
  const savable = new Set(
    levels.map(({ variantId, locationId }) => `${variantId}:${locationId}`),
  );
  if (
    !lines.every((line) => savable.has(`${line.variantId}:${line.locationId}`))
  ) {
    throw new AppError(
      409,
      "LINES_NOT_SAVABLE",
      "Some variants were deleted, or are no longer tracked or stocked.",
    );
  }
}

export async function insertBatch(
  tx: Prisma.TransactionClient,
  user: BatchUser,
  { clientRequestId, note, lines }: BatchToInsert,
) {
  const { id } = await tx.stockBatch.create({
    data: {
      clientRequestId,
      note: note || null,
      createdById: user.id,
      lines: { createMany: { data: lines } },
    },
    select: { id: true },
  });
  await tx.activityEvent.create({
    data: {
      actorType: "user",
      actorId: user.id,
      type: "batch_saved",
      entityType: "stock_batch",
      entityId: id,
      data: { lines: lines.length, note: note || null },
    },
    select: { id: true },
  });
  return id;
}
