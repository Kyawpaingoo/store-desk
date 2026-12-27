-- Trigram indexes for the grid search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "stock_batch_status" AS ENUM ('processing', 'completed');

-- CreateEnum
CREATE TYPE "stock_batch_line_status" AS ENUM ('pending', 'sending', 'applied', 'conflict', 'failed', 'resolved');

-- CreateEnum
CREATE TYPE "sync_type" AS ENUM ('import', 'reconcile');

-- CreateEnum
CREATE TYPE "sync_status" AS ENUM ('running', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "actor_type" AS ENUM ('user', 'shopify', 'system');

-- CreateEnum
CREATE TYPE "activity_type" AS ENUM ('import_completed', 'batch_saved', 'stock_applied', 'stock_conflict', 'conflict_resolved', 'stock_reconciled', 'stock_changed');

-- CreateEnum
CREATE TYPE "activity_entity_type" AS ENUM ('variant', 'stock_batch', 'sync_run');

-- CreateTable
CREATE TABLE "variants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shopify_variant_id" TEXT NOT NULL,
    "shopify_inventory_item_id" TEXT NOT NULL,
    "shopify_product_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "product_title" TEXT NOT NULL,
    "variant_title" TEXT NOT NULL,
    "tracked" BOOLEAN NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shopify_location_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_levels" (
    "variant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "available" INTEGER NOT NULL,
    "shopify_updated_at" TIMESTAMPTZ(3) NOT NULL,
    "synced_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_levels_pkey" PRIMARY KEY ("variant_id","location_id")
);

-- CreateTable
CREATE TABLE "stock_batches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_request_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "note" TEXT,
    "status" "stock_batch_status" NOT NULL DEFAULT 'processing',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_batch_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "batch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "from_quantity" INTEGER NOT NULL,
    "to_quantity" INTEGER NOT NULL,
    "idempotency_key" UUID NOT NULL DEFAULT gen_random_uuid(),
    "status" "stock_batch_line_status" NOT NULL DEFAULT 'pending',
    "claimed_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "result_unknown" BOOLEAN NOT NULL DEFAULT false,
    "shopify_quantity" INTEGER,
    "error_code" TEXT,
    "resolves_line_id" UUID,

    CONSTRAINT "stock_batch_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_receipts" (
    "webhook_id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_receipts_pkey" PRIMARY KEY ("webhook_id")
);

-- CreateTable
CREATE TABLE "sync_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" "sync_type" NOT NULL,
    "status" "sync_status" NOT NULL DEFAULT 'running',
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "heartbeat_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "bulk_operation_id" TEXT,
    "position" BIGINT NOT NULL DEFAULT 0,
    "rows_changed" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_type" "actor_type" NOT NULL,
    "actor_id" UUID,
    "type" "activity_type" NOT NULL,
    "entity_type" "activity_entity_type" NOT NULL,
    "entity_id" UUID NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "variants_shopify_variant_id_key" ON "variants"("shopify_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "variants_shopify_inventory_item_id_key" ON "variants"("shopify_inventory_item_id");

-- CreateIndex
CREATE INDEX "variants_product_title_id_idx" ON "variants"("product_title", "id");

-- CreateIndex
CREATE INDEX "variants_sku_id_idx" ON "variants"("sku", "id");

-- CreateIndex
CREATE INDEX "variants_search_idx" ON "variants" USING GIN ("sku" gin_trgm_ops, "product_title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "variants_shopify_product_id_idx" ON "variants"("shopify_product_id");

-- CreateIndex
CREATE UNIQUE INDEX "locations_shopify_location_id_key" ON "locations"("shopify_location_id");

-- CreateIndex
CREATE INDEX "stock_levels_location_id_available_variant_id_idx" ON "stock_levels"("location_id", "available", "variant_id");

-- CreateIndex
CREATE INDEX "stock_levels_location_id_synced_at_idx" ON "stock_levels"("location_id", "synced_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_batches_client_request_id_key" ON "stock_batches"("client_request_id");

-- CreateIndex
CREATE INDEX "stock_batches_created_by_created_at_idx" ON "stock_batches"("created_by", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "stock_batch_lines_idempotency_key_key" ON "stock_batch_lines"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_batch_lines_resolves_line_id_key" ON "stock_batch_lines"("resolves_line_id");

-- CreateIndex
CREATE INDEX "stock_batch_lines_batch_id_status_idx" ON "stock_batch_lines"("batch_id", "status");

-- CreateIndex
CREATE INDEX "stock_batch_lines_variant_id_idx" ON "stock_batch_lines"("variant_id");

-- CreateIndex
CREATE INDEX "stock_batch_lines_location_id_idx" ON "stock_batch_lines"("location_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_batch_lines_batch_id_variant_id_location_id_key" ON "stock_batch_lines"("batch_id", "variant_id", "location_id");

-- CreateIndex
CREATE INDEX "activity_events_created_at_id_idx" ON "activity_events"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "activity_events_actor_id_created_at_id_idx" ON "activity_events"("actor_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "activity_events_entity_id_created_at_id_idx" ON "activity_events"("entity_id", "created_at" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batch_lines" ADD CONSTRAINT "stock_batch_lines_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "stock_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batch_lines" ADD CONSTRAINT "stock_batch_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batch_lines" ADD CONSTRAINT "stock_batch_lines_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batch_lines" ADD CONSTRAINT "stock_batch_lines_resolves_line_id_fkey" FOREIGN KEY ("resolves_line_id") REFERENCES "stock_batch_lines"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Everything below is maintained by hand, because schema.prisma does not describe it.

CREATE UNIQUE INDEX "sync_runs_one_running_per_type" ON "sync_runs"("type") WHERE "status" = 'running';

ALTER TABLE "variants"
    ADD CONSTRAINT "variants_shopify_variant_id_check" CHECK ("shopify_variant_id" ~ '^gid://shopify/ProductVariant/[0-9]+$'),
    ADD CONSTRAINT "variants_shopify_inventory_item_id_check" CHECK ("shopify_inventory_item_id" ~ '^gid://shopify/InventoryItem/[0-9]+$'),
    ADD CONSTRAINT "variants_shopify_product_id_check" CHECK ("shopify_product_id" ~ '^gid://shopify/Product/[0-9]+$');

ALTER TABLE "locations"
    ADD CONSTRAINT "locations_shopify_location_id_check" CHECK ("shopify_location_id" ~ '^gid://shopify/Location/[0-9]+$');

ALTER TABLE "stock_batch_lines"
    ADD CONSTRAINT "stock_batch_lines_to_quantity_check" CHECK ("to_quantity" BETWEEN 0 AND 1000000),
    ADD CONSTRAINT "stock_batch_lines_attempts_check" CHECK ("attempts" >= 0 AND ("attempts" > 0 OR "status" = 'pending')),
    ADD CONSTRAINT "stock_batch_lines_claim_check" CHECK (("status" = 'sending') = ("claimed_at" IS NOT NULL)),
    ADD CONSTRAINT "stock_batch_lines_conflict_check" CHECK ("status" <> 'conflict' OR "shopify_quantity" IS NOT NULL),
    ADD CONSTRAINT "stock_batch_lines_failed_check" CHECK ("status" <> 'failed' OR "error_code" IS NOT NULL),
    ADD CONSTRAINT "stock_batch_lines_resolves_line_check" CHECK ("resolves_line_id" <> "id");

ALTER TABLE "sync_runs"
    ADD CONSTRAINT "sync_runs_bulk_operation_id_check" CHECK ("bulk_operation_id" ~ '^gid://shopify/BulkOperation/[0-9]+$'),
    ADD CONSTRAINT "sync_runs_finished_check" CHECK (("status" = 'running') = ("finished_at" IS NULL)),
    ADD CONSTRAINT "sync_runs_failed_check" CHECK ("status" <> 'failed' OR "error" IS NOT NULL),
    ADD CONSTRAINT "sync_runs_position_check" CHECK ("position" >= 0),
    ADD CONSTRAINT "sync_runs_rows_changed_check" CHECK ("rows_changed" >= 0);

ALTER TABLE "activity_events"
    ADD CONSTRAINT "activity_events_actor_check" CHECK (("actor_type" = 'user') = ("actor_id" IS NOT NULL)),
    ADD CONSTRAINT "activity_events_data_check" CHECK (jsonb_typeof("data") = 'object');

-- Only the demo reset may delete events, and only after it checks DEMO_MODE. In the same
-- transaction as the DELETE it must run:
--   SELECT set_config('stockdesk.demo_reset', pg_current_xact_id()::text, true);
-- The value is the transaction ID, so a setting left on a pooled connection allows nothing.
CREATE FUNCTION "activity_events_insert_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE'
        AND current_setting('stockdesk.demo_reset', true) = pg_current_xact_id()::text
    THEN
        RETURN NULL;
    END IF;
    RAISE EXCEPTION 'activity_events is insert only, % refused', TG_OP
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER "activity_events_insert_only"
    BEFORE UPDATE OR DELETE OR TRUNCATE ON "activity_events"
    FOR EACH STATEMENT EXECUTE FUNCTION "activity_events_insert_only"();
