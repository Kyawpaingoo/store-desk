-- AlterEnum
ALTER TYPE "activity_type" ADD VALUE 'import_failed';

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "synced_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "sync_runs" ADD COLUMN     "claim_id" UUID,
ADD COLUMN     "requested_at" TIMESTAMPTZ(3),
ADD COLUMN     "row_count" INTEGER,
ADD COLUMN     "rows_read" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "snapshot_at" TIMESTAMPTZ(3),
ADD COLUMN     "started_by" UUID;

-- AlterTable
ALTER TABLE "variants" ADD COLUMN     "synced_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "sync_runs_started_by_idx" ON "sync_runs"("started_by");

-- AddForeignKey
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Everything below is maintained by hand, because schema.prisma does not describe it.

ALTER TABLE "sync_runs"
    ADD CONSTRAINT "sync_runs_claim_check" CHECK ("claim_id" IS NULL OR "status" = 'running'),
    ADD CONSTRAINT "sync_runs_rows_check" CHECK ("rows_read" >= 0 AND "row_count" >= 0);
