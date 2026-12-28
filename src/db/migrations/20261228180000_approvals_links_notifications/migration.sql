-- CreateEnum
CREATE TYPE "approval_decision" AS ENUM ('approved', 'rejected');

-- CreateEnum
CREATE TYPE "supplier_reply" AS ENUM ('accepted', 'declined');

-- AlterEnum
ALTER TYPE "activity_entity_type" ADD VALUE 'purchase_order';

-- AlterEnum
ALTER TYPE "activity_type" ADD VALUE 'batch_finished_with_conflicts';
ALTER TYPE "activity_type" ADD VALUE 'order_submitted';
ALTER TYPE "activity_type" ADD VALUE 'order_approved';
ALTER TYPE "activity_type" ADD VALUE 'order_rejected';
ALTER TYPE "activity_type" ADD VALUE 'order_sent';
ALTER TYPE "activity_type" ADD VALUE 'order_accepted';
ALTER TYPE "activity_type" ADD VALUE 'order_declined';
ALTER TYPE "activity_type" ADD VALUE 'order_received';
ALTER TYPE "activity_type" ADD VALUE 'order_cancelled';

-- AlterEnum
ALTER TYPE "actor_type" ADD VALUE 'supplier';

-- CreateTable
CREATE TABLE "approvals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purchase_order_id" UUID NOT NULL,
    "order_version" INTEGER NOT NULL,
    "decision" "approval_decision" NOT NULL,
    "decided_by" UUID NOT NULL,
    "note" TEXT,
    "decided_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purchase_order_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "responded_at" TIMESTAMPTZ(3),
    "reply" "supplier_reply",
    "decline_reason" TEXT,

    CONSTRAINT "supplier_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "approvals_decided_by_idx" ON "approvals"("decided_by");

-- CreateIndex
CREATE UNIQUE INDEX "approvals_purchase_order_id_order_version_key" ON "approvals"("purchase_order_id", "order_version");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_links_token_hash_key" ON "supplier_links"("token_hash");

-- CreateIndex
CREATE INDEX "supplier_links_purchase_order_id_idx" ON "supplier_links"("purchase_order_id");

-- CreateIndex
CREATE INDEX "supplier_links_created_by_idx" ON "supplier_links"("created_by");

-- CreateIndex
CREATE INDEX "notifications_event_id_idx" ON "notifications"("event_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_event_id_key" ON "notifications"("user_id", "event_id");

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "supplier_links" ADD CONSTRAINT "supplier_links_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_links" ADD CONSTRAINT "supplier_links_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "activity_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Everything below is maintained by hand, because schema.prisma does not describe it.

CREATE UNIQUE INDEX "supplier_links_one_open_per_order" ON "supplier_links"("purchase_order_id") WHERE "revoked_at" IS NULL AND "responded_at" IS NULL;

CREATE UNIQUE INDEX "supplier_links_one_reply_per_order" ON "supplier_links"("purchase_order_id") WHERE "responded_at" IS NOT NULL;

CREATE INDEX "notifications_unread_idx" ON "notifications"("user_id") WHERE "read_at" IS NULL;

-- A CHECK accepts null, so a required text also needs IS NOT NULL.
ALTER TABLE "approvals"
    ADD CONSTRAINT "approvals_order_version_check" CHECK ("order_version" >= 1),
    ADD CONSTRAINT "approvals_note_check" CHECK ("decision" <> 'rejected' OR ("note" IS NOT NULL AND "note" ~ '\S'));

ALTER TABLE "supplier_links"
    ADD CONSTRAINT "supplier_links_token_hash_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "supplier_links_expires_at_check" CHECK ("expires_at" > "created_at"),
    ADD CONSTRAINT "supplier_links_reply_check" CHECK (("reply" IS NULL) = ("responded_at" IS NULL)),
    ADD CONSTRAINT "supplier_links_reply_time_check" CHECK ("responded_at" < "expires_at" AND "responded_at" <= "revoked_at"),
    ADD CONSTRAINT "supplier_links_decline_reason_check" CHECK (
        CASE WHEN "reply" = 'declined'
            THEN "decline_reason" IS NOT NULL AND "decline_reason" ~ '\S'
            ELSE "decline_reason" IS NULL
        END
    );

CREATE FUNCTION "approvals_insert_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'approvals is insert only, % refused', TG_OP
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER "approvals_insert_only"
    BEFORE UPDATE OR DELETE OR TRUNCATE ON "approvals"
    FOR EACH STATEMENT EXECUTE FUNCTION "approvals_insert_only"();
