-- AlterTable
ALTER TABLE "sync_runs" ADD COLUMN     "failed_attempts" INTEGER NOT NULL DEFAULT 0;
