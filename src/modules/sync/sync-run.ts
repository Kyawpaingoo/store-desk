import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/db/client";
import { Prisma } from "@/db/generated/client";
import type { SyncType } from "@/db/generated/enums";
import { logger } from "@/lib/logger";
import type { SyncProgress } from "./sync-progress";

const HEARTBEAT_MS = 15_000;
const STALE_AFTER_SECONDS = 60;
const TRANSACTION_TIMEOUT_MS = 20_000;

export interface ClaimedRun {
  id: string;
  type: SyncType;
  claimId: string;
  startedById: string | null;
  startedAt: Date;
  requestedAt: Date | null;
  bulkOperationId: string | null;
  snapshotAt: Date | null;
  position: bigint;
  rowCount: number | null;
  rowsRead: number;
  rowsChanged: number;
}

export type Claim = Pick<ClaimedRun, "id" | "claimId">;

/** Another request took the run over, so nothing from this one may be saved. */
export class ClaimLostError extends Error {}

const CLAIMED_COLUMNS = Prisma.sql`
  id, type, claim_id AS "claimId", started_by AS "startedById",
  started_at AS "startedAt", requested_at AS "requestedAt",
  bulk_operation_id AS "bulkOperationId", snapshot_at AS "snapshotAt", position,
  row_count AS "rowCount", rows_read AS "rowsRead", rows_changed AS "rowsChanged"`;

const heldBy = ({ id, claimId }: Claim) =>
  Prisma.sql`id = ${id}::uuid AND claim_id = ${claimId}::uuid AND status = 'running'`;

const progressFields = {
  id: true,
  type: true,
  status: true,
  startedAt: true,
  finishedAt: true,
  startedBy: { select: { name: true } },
  bulkOperationId: true,
  rowCount: true,
  rowsRead: true,
  rowsChanged: true,
  stockCorrected: true,
  error: true,
} satisfies Prisma.SyncRunSelect;

/** Returns the run in progress when there is one. */
export async function openRun(type: SyncType, startedById: string | null) {
  for (;;) {
    try {
      const run = await prisma.syncRun.create({
        data: { type, startedById },
        select: progressFields,
      });
      return { created: true, run: toProgress(run) };
    } catch (error) {
      if (!isUniqueConflict(error)) throw error;
    }

    const running = await prisma.syncRun.findFirst({
      where: { type, status: "running" },
      select: progressFields,
    });
    // The other run can end between the two statements, and then a new one may start.
    if (running) return { created: false, run: toProgress(running) };
  }
}

export async function findLatestRun(type: SyncType) {
  const run = await prisma.syncRun.findFirst({
    where: { type },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    select: progressFields,
  });
  return run && toProgress(run);
}

export async function findRun(type: SyncType, id: string) {
  const run = await prisma.syncRun.findUnique({
    where: { id, type },
    select: progressFields,
  });
  return run && toProgress(run);
}

/** Null when the run has ended or another request is working on it. */
export async function claimRun(
  type: SyncType,
  id: string,
): Promise<ClaimedRun | null> {
  const [run] = await prisma.$queryRaw<ClaimedRun[]>`
    UPDATE sync_runs SET claim_id = ${randomUUID()}::uuid, heartbeat_at = now()
    WHERE id = ${id}::uuid AND type = ${type}::sync_type AND status = 'running' AND (
      claim_id IS NULL
      OR heartbeat_at < now() - make_interval(secs => ${STALE_AFTER_SECONDS})
    )
    RETURNING ${CLAIMED_COLUMNS}`;
  return run ?? null;
}

/** Keeps the claim alive during a slow call to Shopify. */
export async function withHeartbeat<Result>(
  claim: Claim,
  work: () => Promise<Result>,
): Promise<Result> {
  const timer = setInterval(() => {
    prisma.$executeRaw`
      UPDATE sync_runs SET heartbeat_at = now() WHERE ${heldBy(claim)}`.catch(
      (error: unknown) => {
        logger.warn("A sync heartbeat failed", { runId: claim.id, error });
      },
    );
  }, HEARTBEAT_MS);
  try {
    return await work();
  } finally {
    clearInterval(timer);
  }
}

/**
 * Saves one piece of work and the run's new state together. The run stays locked until the
 * commit, so nobody can take it over halfway.
 */
export async function saveProgress(
  claim: Claim,
  save: (tx: Prisma.TransactionClient) => Promise<Prisma.SyncRunUpdateInput>,
): Promise<ClaimedRun> {
  return prisma.$transaction(
    async (tx) => {
      await lockRun(tx, claim);
      await tx.syncRun.update({
        where: { id: claim.id },
        data: await save(tx),
        select: { id: true },
      });
      const [run] = await tx.$queryRaw<ClaimedRun[]>`
        SELECT ${CLAIMED_COLUMNS} FROM sync_runs WHERE id = ${claim.id}::uuid`;
      return run;
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}

/** Ends the run and records its one activity event. */
export async function endRun(
  claim: Claim,
  end: (tx: Prisma.TransactionClient) => Promise<{
    error: string | null;
    rowsChanged: number;
    event: Pick<Prisma.ActivityEventUncheckedCreateInput, "type"> & {
      data: Prisma.InputJsonObject;
    };
  }>,
) {
  await prisma.$transaction(
    async (tx) => {
      const { startedById } = await lockRun(tx, claim);
      const { error, rowsChanged, event } = await end(tx);
      await tx.$executeRaw`
        UPDATE sync_runs SET
          status = ${error === null ? "succeeded" : "failed"}::sync_status,
          finished_at = now(), claim_id = NULL, error = ${error},
          rows_changed = ${rowsChanged}
        WHERE id = ${claim.id}::uuid`;
      await tx.activityEvent.create({
        data: {
          ...event,
          actorType: startedById ? "user" : "system",
          actorId: startedById,
          entityType: "sync_run",
          entityId: claim.id,
        },
        select: { id: true },
      });
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}

/** Returns how many unexpected errors the run has had since it last moved forward. */
export async function countFailedAttempt(claim: Claim): Promise<number> {
  const [run] = await prisma.$queryRaw<{ failedAttempts: number }[]>`
    UPDATE sync_runs SET failed_attempts = failed_attempts + 1
    WHERE ${heldBy(claim)}
    RETURNING failed_attempts AS "failedAttempts"`;
  if (!run) throw new ClaimLostError();
  return run.failedAttempts;
}

/** Lets the next request continue at once. Does nothing when the claim was lost. */
export async function releaseRun(claim: Claim, message: string | null) {
  await prisma.$executeRaw`
    UPDATE sync_runs SET claim_id = NULL, error = ${message}
    WHERE ${heldBy(claim)}`;
}

async function lockRun(tx: Prisma.TransactionClient, claim: Claim) {
  const [run] = await tx.$queryRaw<{ startedById: string | null }[]>`
    UPDATE sync_runs SET heartbeat_at = now(), error = NULL
    WHERE ${heldBy(claim)}
    RETURNING started_by AS "startedById"`;
  if (!run) throw new ClaimLostError();
  return run;
}

function toProgress({
  bulkOperationId,
  startedAt,
  finishedAt,
  startedBy,
  error,
  ...run
}: Prisma.SyncRunGetPayload<{ select: typeof progressFields }>): SyncProgress {
  const phase = bulkOperationId
    ? run.rowCount === null
      ? "waiting_for_shopify"
      : "saving"
    : "starting";
  return {
    ...run,
    phase: run.status === "running" ? phase : null,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt?.toISOString() ?? null,
    startedBy: startedBy?.name ?? null,
    message: error,
  };
}

function isUniqueConflict(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}
