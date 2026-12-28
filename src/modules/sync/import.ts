import "server-only";
import { z } from "zod";
import { prisma } from "@/db/client";
import { Prisma } from "@/db/generated/client";
import type { Role } from "@/db/generated/enums";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getShopifyClient } from "@/modules/shopify";
import type {
  ShopifyClient,
  UnfinishedImport,
} from "@/modules/shopify/shopify-client";
import { ShopifyError } from "@/modules/shopify/shopify-error";
import { recordStockChanges } from "@/modules/stock/stock-events";
import { ImportFailure, MESSAGES, shopifyFailure } from "./import-failure";
import {
  removeMissingRows,
  saveLevels,
  saveLocations,
  saveVariants,
  type Snapshot,
} from "./import-rows";
import {
  type ClaimedRun,
  ClaimLostError,
  claimRun,
  countFailedAttempt,
  endRun,
  findLatestRun,
  findRun,
  openRun,
  releaseRun,
  saveProgress,
  withHeartbeat,
} from "./sync-run";
import type { ProcessAnswer } from "./sync-progress";

// A step can take about 220 seconds when every request to Shopify is retried, and Vercel Hobby
// stops a function after 300.
const WORK_MS = 60_000;

const MAX_FAILED_ATTEMPTS = 5;

const databaseErrorSchema = z.object({
  driverAdapterError: z.object({
    cause: z.object({ originalCode: z.string() }),
  }),
});

const WAIT_SECONDS = { shopifyRuns: 3, otherRequest: 5, trouble: 15, busy: 30 };

interface User {
  id: string;
  role: Role;
}

/** The new state when there is more to do, a pause, or null when the run has ended. */
type StepResult = ClaimedRun | Pause | null;

class Pause {
  constructor(
    readonly seconds: number,
    readonly message: string | null = null,
  ) {}
}

export async function startImport(user: User) {
  requireManager(user);
  return openImport(user.id);
}

/** Started by the daily job when the user is null. */
export async function openImport(userId: string | null) {
  // Throws when Shopify is not set up, before a run exists that could never finish.
  getShopifyClient();
  return openRun("import", userId);
}

export async function getLatestImport(user: User) {
  requireManager(user);
  return findLatestRun("import");
}

export async function processImport(
  user: User,
  runId: string,
  workMs = WORK_MS,
): Promise<ProcessAnswer> {
  requireManager(user);
  return continueImport(runId, workMs);
}

/** Does up to about a minute of work, then says when to call again. */
export async function continueImport(
  runId: string,
  workMs = WORK_MS,
): Promise<ProcessAnswer> {
  const shopify = getShopifyClient();

  const claimed = await claimRun("import", runId);
  const seconds = claimed
    ? await work(shopify, claimed, Date.now() + workMs)
    : WAIT_SECONDS.otherRequest;

  const run = await findRun("import", runId);
  if (!run) {
    throw new AppError(404, "SYNC_RUN_NOT_FOUND", "This import does not exist.");
  }
  return {
    run,
    nextRequestInSeconds: run.status === "running" ? seconds : null,
  };
}

function requireManager({ role }: User) {
  if (role !== "manager") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to do this.",
    );
  }
}

/** Returns how many seconds to wait before the next request. */
async function work(
  shopify: ShopifyClient,
  claimed: ClaimedRun,
  stopAt: number,
): Promise<number> {
  let run = claimed;
  try {
    for (;;) {
      const result = await withHeartbeat(run, () => takeStep(shopify, run));
      if (result === null) return 0;
      if (result instanceof Pause) {
        await releaseRun(run, result.message);
        return result.seconds;
      }
      run = result;
      if (Date.now() >= stopAt) {
        await releaseRun(run, null);
        return 0;
      }
    }
  } catch (error) {
    if (error instanceof ClaimLostError) return WAIT_SECONDS.otherRequest;
    return recover(run, error);
  }
}

async function recover(run: ClaimedRun, error: unknown): Promise<number> {
  if (error instanceof ShopifyError && error.reason) {
    logger.warn("An import waits for Shopify", {
      runId: run.id,
      code: error.code,
    });
    await releaseRun(run, MESSAGES.notAnswering);
    return WAIT_SECONDS.trouble;
  }

  const failure = toFailure(error) ?? (await giveUp(run));
  if (!failure) {
    await releaseRun(run, null).catch((releaseError: unknown) => {
      logger.warn("An import could not be released", {
        runId: run.id,
        error: releaseError,
      });
    });
    throw error;
  }

  logger.error("An import failed", {
    runId: run.id,
    code: failure.code,
    error,
  });
  try {
    await failImport(run, failure.message);
  } catch (lost) {
    if (!(lost instanceof ClaimLostError)) throw lost;
    return WAIT_SECONDS.otherRequest;
  }
  return 0;
}

/** Null while the run may be tried again. Without a limit, a run that can never finish blocks every new one. */
async function giveUp(run: ClaimedRun): Promise<ImportFailure | null> {
  try {
    const attempts = await countFailedAttempt(run);
    return attempts >= MAX_FAILED_ATTEMPTS
      ? new ImportFailure("UNEXPECTED", MESSAGES.unexpected)
      : null;
  } catch (error) {
    logger.warn("A failed import attempt was not counted", {
      runId: run.id,
      error,
    });
    return null;
  }
}

function takeStep(
  shopify: ShopifyClient,
  run: ClaimedRun,
): Promise<StepResult> {
  const { bulkOperationId, requestedAt, snapshotAt, rowCount } = run;
  if (!bulkOperationId || !requestedAt) return requestFile(shopify, run);
  if (!snapshotAt || rowCount === null) {
    return openFile(shopify, run, bulkOperationId, requestedAt);
  }
  return readChunk(
    shopify,
    { ...run, rowCount },
    bulkOperationId,
    { requestedAt, snapshotAt },
  );
}

async function requestFile(
  shopify: ShopifyClient,
  run: ClaimedRun,
): Promise<StepResult> {
  // Kept after an attempt with an unknown result, because Shopify may have started then.
  await saveProgress(run, async (tx) => {
    await tx.$executeRaw`
      UPDATE sync_runs SET requested_at = now()
      WHERE id = ${run.id}::uuid AND requested_at IS NULL`;
    return {};
  });

  const start = await shopify.startImport(run.id);
  switch (start.status) {
    case "started":
      return saveProgress(run, async () => ({
        bulkOperationId: start.operationId,
        failedAttempts: 0,
      }));
    case "busy":
      return new Pause(WAIT_SECONDS.busy, MESSAGES.busy);
    case "unknown":
      return new Pause(WAIT_SECONDS.trouble, MESSAGES.notAnswering);
    case "access_denied":
      throw new ImportFailure("ACCESS_DENIED", start.message);
    case "rejected":
      throw shopifyFailure(start.code);
  }
}

async function openFile(
  shopify: ShopifyClient,
  run: ClaimedRun,
  operationId: string,
  requestedAt: Date,
): Promise<StepResult> {
  const file = await shopify.readImportStatus(operationId);
  if (file.status !== "completed") return waitOrFail(file);

  const { startedAt: snapshotAt, rowCount } = file;
  const locations = await shopify.listLocations();
  return saveProgress(run, async (tx) => ({
    snapshotAt,
    rowCount,
    failedAttempts: 0,
    rowsChanged: {
      increment: await saveLocations(tx, locations, { requestedAt, snapshotAt }),
    },
  }));
}

async function readChunk(
  shopify: ShopifyClient,
  run: ClaimedRun & { rowCount: number },
  operationId: string,
  snapshot: Snapshot,
): Promise<StepResult> {
  const chunk = await shopify.readImportChunk(operationId, Number(run.position));
  if (chunk.status !== "read") return waitOrFail(chunk);

  const { variants, levels, position, done } = chunk;
  const saved = await saveProgress(run, async (tx) => {
    const changedVariants = await saveVariants(tx, variants, snapshot);
    const { changed, corrections } = await saveLevels(tx, levels, snapshot);
    const corrected = await recordStockChanges(tx, corrections, {
      type: "stock_reconciled",
      actorType: run.startedById ? "user" : "system",
      actorId: run.startedById,
    });
    return {
      position: BigInt(position),
      // The end of the file is read again when finishing fails, and that is not progress.
      ...(position > Number(run.position) && { failedAttempts: 0 }),
      rowsRead: { increment: variants.length + levels.length },
      rowsChanged: { increment: changedVariants + changed },
      stockCorrected: { increment: corrected },
    };
  });
  if (!done) return saved;

  if (saved.rowsRead !== run.rowCount) {
    throw new ImportFailure("ROW_COUNT", MESSAGES.incomplete);
  }
  await completeImport(saved, snapshot);
  return null;
}

function waitOrFail(file: UnfinishedImport): Pause {
  switch (file.status) {
    case "running":
      return new Pause(WAIT_SECONDS.shopifyRuns);
    case "failed":
      throw new ImportFailure(file.code, MESSAGES.failed);
    case "cancelled":
      throw new ImportFailure("CANCELLED", MESSAGES.cancelled);
    case "expired":
      throw new ImportFailure("EXPIRED", MESSAGES.expired);
    case "not_found":
      throw new ImportFailure("NOT_FOUND", MESSAGES.expired);
  }
}

async function completeImport(run: ClaimedRun, snapshot: Snapshot) {
  await endRun(run, async (tx) => {
    const removed = await removeMissingRows(tx, snapshot);
    const rowsChanged =
      run.rowsChanged +
      removed.variants +
      removed.stockLevels +
      removed.locations;
    return {
      error: null,
      rowsChanged,
      event: {
        type: "import_completed",
        data: {
          startedAt: run.startedAt.toISOString(),
          rowsRead: run.rowsRead,
          rowsChanged,
          removed,
        },
      },
    };
  });

  // The grid search ignores its index until a vacuum merges the rows of a bulk write.
  // https://www.postgresql.org/docs/18/gin.html#GIN-FAST-UPDATE
  try {
    await prisma.$executeRaw`VACUUM (ANALYZE) variants, locations, stock_levels`;
  } catch (error) {
    logger.warn("The vacuum after an import failed", { runId: run.id, error });
  }
}

/** The changes saved so far stay. Nothing is removed. */
async function failImport(run: ClaimedRun, message: string) {
  await endRun(run, async (tx) => {
    const { rowsRead, rowsChanged } = await tx.syncRun.findUniqueOrThrow({
      where: { id: run.id },
      select: { rowsRead: true, rowsChanged: true },
    });
    return {
      error: message,
      rowsChanged,
      event: {
        type: "import_failed",
        data: {
          startedAt: run.startedAt.toISOString(),
          rowsRead,
          rowsChanged,
          message,
        },
      },
    };
  });
}

function toFailure(error: unknown): ImportFailure | null {
  if (error instanceof ImportFailure) return error;
  if (error instanceof ShopifyError) return shopifyFailure(error.code);
  if (refusesData(error)) {
    return new ImportFailure("INVALID_ROW", MESSAGES.invalidRow);
  }
  return null;
}

/** PostgreSQL error classes 21 to 23. Any other error, such as a lost connection, can pass. */
function refusesData(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const { data } = databaseErrorSchema.safeParse(error.meta);
  return /^2[123]/.test(data?.driverAdapterError.cause.originalCode ?? "");
}
