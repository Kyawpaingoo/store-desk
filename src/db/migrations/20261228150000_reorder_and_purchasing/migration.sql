-- CreateEnum
CREATE TYPE "currency" AS ENUM ('USD', 'GBP', 'THB');

-- CreateEnum
CREATE TYPE "purchase_order_status" AS ENUM ('draft', 'submitted', 'approved', 'sent', 'accepted', 'declined', 'received', 'cancelled');

-- AlterEnum
ALTER TYPE "sync_type" ADD VALUE 'sales';

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "email" TEXT,
    "currency" "currency" NOT NULL,
    "lead_time_days" INTEGER,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "supplier_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "unit_cost_minor" BIGINT NOT NULL,
    "carton_size" INTEGER,
    "minimum_order" INTEGER NOT NULL DEFAULT 0,
    "preferred" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "supplier_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reorder_settings" (
    "variant_id" UUID NOT NULL,
    "safety_stock" INTEGER NOT NULL DEFAULT 0,
    "cover_days" INTEGER NOT NULL DEFAULT 30,

    CONSTRAINT "reorder_settings_pkey" PRIMARY KEY ("variant_id")
);

-- CreateTable
CREATE TABLE "daily_sales" (
    "variant_id" UUID NOT NULL,
    "sales_date" DATE NOT NULL,
    "units" INTEGER NOT NULL,

    CONSTRAINT "daily_sales_pkey" PRIMARY KEY ("variant_id","sales_date")
);

-- CreateTable
CREATE TABLE "fx_rates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "from_currency" "currency" NOT NULL,
    "to_currency" "currency" NOT NULL,
    "rate" DECIMAL(18,8) NOT NULL,
    "effective_at" TIMESTAMPTZ(3) NOT NULL,
    "entered_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fx_rates_pkey" PRIMARY KEY ("id")
);

CREATE SEQUENCE "purchase_order_number_seq";

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "number" TEXT NOT NULL DEFAULT ('PO-'::text || to_char(nextval('purchase_order_number_seq'::regclass), 'FM999999999990000'::text)),
    "client_request_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" "purchase_order_status" NOT NULL DEFAULT 'draft',
    "currency" "currency" NOT NULL,
    "freight_minor" BIGINT NOT NULL DEFAULT 0,
    "duty_rate" DECIMAL(7,6) NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL,
    "fx_snapshot" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "submitted_at" TIMESTAMPTZ(3),

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purchase_order_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" BIGINT NOT NULL,
    "line_total_minor" BIGINT NOT NULL,
    "freight_share_minor" BIGINT NOT NULL DEFAULT 0,
    "duty_minor" BIGINT NOT NULL DEFAULT 0,
    "suggestion" JSONB NOT NULL,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_name_key" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "supplier_items_variant_id_idx" ON "supplier_items"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_items_supplier_id_variant_id_key" ON "supplier_items"("supplier_id", "variant_id");

-- CreateIndex
CREATE INDEX "fx_rates_newest_idx" ON "fx_rates"("from_currency", "to_currency", "effective_at" DESC, "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "fx_rates_entered_by_idx" ON "fx_rates"("entered_by");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_number_key" ON "purchase_orders"("number");

-- CreateIndex
CREATE INDEX "purchase_orders_created_at_id_idx" ON "purchase_orders"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "purchase_orders_status_created_at_id_idx" ON "purchase_orders"("status", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "purchase_orders_supplier_id_idx" ON "purchase_orders"("supplier_id");

-- CreateIndex
CREATE INDEX "purchase_orders_created_by_idx" ON "purchase_orders"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_client_request_id_supplier_id_key" ON "purchase_orders"("client_request_id", "supplier_id");

-- CreateIndex
CREATE INDEX "purchase_order_lines_variant_id_idx" ON "purchase_order_lines"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_lines_purchase_order_id_variant_id_key" ON "purchase_order_lines"("purchase_order_id", "variant_id");

-- AddForeignKey
ALTER TABLE "supplier_items" ADD CONSTRAINT "supplier_items_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_items" ADD CONSTRAINT "supplier_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reorder_settings" ADD CONSTRAINT "reorder_settings_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_sales" ADD CONSTRAINT "daily_sales_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_entered_by_fkey" FOREIGN KEY ("entered_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Everything below is maintained by hand, because schema.prisma does not describe it.

ALTER SEQUENCE "purchase_order_number_seq" OWNED BY "purchase_orders"."number";

CREATE UNIQUE INDEX "supplier_items_one_preferred_per_variant" ON "supplier_items"("variant_id") WHERE "preferred";

ALTER TABLE "suppliers"
    ADD CONSTRAINT "suppliers_lead_time_days_check" CHECK ("lead_time_days" >= 0);

ALTER TABLE "supplier_items"
    ADD CONSTRAINT "supplier_items_unit_cost_minor_check" CHECK ("unit_cost_minor" >= 0),
    ADD CONSTRAINT "supplier_items_carton_size_check" CHECK ("carton_size" >= 1),
    ADD CONSTRAINT "supplier_items_minimum_order_check" CHECK ("minimum_order" >= 0);

ALTER TABLE "reorder_settings"
    ADD CONSTRAINT "reorder_settings_safety_stock_check" CHECK ("safety_stock" >= 0),
    ADD CONSTRAINT "reorder_settings_cover_days_check" CHECK ("cover_days" >= 0);

ALTER TABLE "daily_sales"
    ADD CONSTRAINT "daily_sales_units_check" CHECK ("units" >= 0);

-- PostgreSQL sorts NaN above every number, so "rate" > 0 alone accepts it.
ALTER TABLE "fx_rates"
    ADD CONSTRAINT "fx_rates_rate_check" CHECK ("rate" > 0 AND "rate" < 'NaN'),
    ADD CONSTRAINT "fx_rates_currencies_check" CHECK ("from_currency" <> "to_currency");

ALTER TABLE "purchase_orders"
    ADD CONSTRAINT "purchase_orders_freight_minor_check" CHECK ("freight_minor" >= 0),
    ADD CONSTRAINT "purchase_orders_duty_rate_check" CHECK ("duty_rate" BETWEEN 0 AND 1),
    ADD CONSTRAINT "purchase_orders_total_minor_check" CHECK ("total_minor" >= 0),
    ADD CONSTRAINT "purchase_orders_fx_snapshot_check" CHECK (jsonb_typeof("fx_snapshot") = 'object'),
    ADD CONSTRAINT "purchase_orders_draft_check" CHECK ("status" <> 'draft' OR "fx_snapshot" IS NULL),
    ADD CONSTRAINT "purchase_orders_submitted_check" CHECK (
        "status" IN ('draft', 'cancelled') OR ("submitted_at" IS NOT NULL AND "fx_snapshot" IS NOT NULL)
    );

ALTER TABLE "purchase_order_lines"
    ADD CONSTRAINT "purchase_order_lines_quantity_check" CHECK ("quantity" > 0),
    ADD CONSTRAINT "purchase_order_lines_unit_cost_minor_check" CHECK ("unit_cost_minor" >= 0),
    ADD CONSTRAINT "purchase_order_lines_line_total_minor_check" CHECK ("line_total_minor" = "quantity" * "unit_cost_minor"),
    ADD CONSTRAINT "purchase_order_lines_freight_share_minor_check" CHECK ("freight_share_minor" >= 0),
    ADD CONSTRAINT "purchase_order_lines_duty_minor_check" CHECK ("duty_minor" >= 0),
    ADD CONSTRAINT "purchase_order_lines_suggestion_check" CHECK (jsonb_typeof("suggestion") = 'object');

CREATE FUNCTION "fx_rates_insert_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'fx_rates is insert only, % refused', TG_OP
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER "fx_rates_insert_only"
    BEFORE UPDATE OR DELETE OR TRUNCATE ON "fx_rates"
    FOR EACH STATEMENT EXECUTE FUNCTION "fx_rates_insert_only"();
