BEGIN;
-- CreateEnum
CREATE TYPE "PaymentInstallmentStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReceiptAction" AS ENUM ('PAID', 'REVERSED');

-- CreateTable
CREATE TABLE "SaleFinancialPlan" (
    "saleId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "category" "Category" NOT NULL,
    "plannedAmount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleFinancialPlan_pkey" PRIMARY KEY ("saleId")
);

-- CreateTable
CREATE TABLE "PaymentInstallment" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "installmentNumber" INTEGER NOT NULL,
    "dueDate" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "PaymentInstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentInstallment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReceiptEvent" (
    "id" TEXT NOT NULL,
    "installmentId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" "ReceiptAction" NOT NULL,
    "paidAt" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReceiptEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SaleFinancialPlan_category_productId_idx" ON "SaleFinancialPlan"("category", "productId");

-- CreateIndex
CREATE INDEX "PaymentInstallment_status_dueDate_idx" ON "PaymentInstallment"("status", "dueDate");

-- CreateIndex
CREATE INDEX "PaymentInstallment_status_paidAt_idx" ON "PaymentInstallment"("status", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentInstallment_saleId_installmentNumber_key" ON "PaymentInstallment"("saleId", "installmentNumber");

-- CreateIndex
CREATE INDEX "PaymentReceiptEvent_installmentId_createdAt_idx" ON "PaymentReceiptEvent"("installmentId", "createdAt");

-- AddForeignKey
ALTER TABLE "SaleFinancialPlan" ADD CONSTRAINT "SaleFinancialPlan_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleFinancialPlan" ADD CONSTRAINT "SaleFinancialPlan_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentInstallment" ADD CONSTRAINT "PaymentInstallment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReceiptEvent" ADD CONSTRAINT "PaymentReceiptEvent_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "PaymentInstallment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReceiptEvent" ADD CONSTRAINT "PaymentReceiptEvent_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentInstallment" ADD CONSTRAINT "installment_amount_number" CHECK ("amount" >= 0 AND "installmentNumber" >= 0);
ALTER TABLE "PaymentInstallment" ADD CONSTRAINT "installment_paid_date" CHECK (("status" = 'PAID' AND "paidAt" IS NOT NULL) OR ("status" <> 'PAID' AND "paidAt" IS NULL));
ALTER TABLE "SaleFinancialPlan" ADD CONSTRAINT "financial_plan_nonnegative" CHECK ("plannedAmount" >= 0);

CREATE FUNCTION initialize_sale_finance(sale_id TEXT) RETURNS void AS $$
DECLARE s "Sale"%ROWTYPE; snap "SaleSnapshot"%ROWTYPE; product_id TEXT; category_value "Category";
DECLARE n INTEGER; last_amount NUMERIC; i INTEGER;
BEGIN
  SELECT * INTO s FROM "Sale" WHERE "id" = sale_id;
  IF s."status" <> 'COMPLETED' THEN RETURN; END IF;
  SELECT * INTO snap FROM "SaleSnapshot" WHERE "saleId" = sale_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Financial plan requires frozen sale snapshot'; END IF;
  SELECT u."productId", p."category" INTO product_id, category_value FROM "EquipmentUnit" u JOIN "Product" p ON p."id" = u."productId" WHERE u."id" = s."equipmentUnitId";
  INSERT INTO "SaleFinancialPlan" ("saleId", "productId", "category", "plannedAmount") VALUES (sale_id, product_id, category_value, snap."totalValue") ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  n := snap."installmentCount";
  IF snap."installmentBalance" = 0 THEN
    INSERT INTO "PaymentInstallment" ("id","saleId","installmentNumber","dueDate","amount","updatedAt") VALUES (md5(sale_id || ':1'),sale_id,1,snap."saleDate"::date,snap."totalValue",CURRENT_TIMESTAMP);
  ELSE
    last_amount := COALESCE(snap."lastInstallmentValue", snap."installmentBalance" - snap."installmentValue" * (n - 1));
    IF n < 1 OR n > 999 OR last_amount <= 0 OR snap."firstInstallmentDate" IS NULL THEN RAISE EXCEPTION 'Historical installment plan is inconsistent for sale %; review frozen terms before backfill', s."number"; END IF;
    IF snap."totalValue" > snap."installmentBalance" THEN
      INSERT INTO "PaymentInstallment" ("id","saleId","installmentNumber","dueDate","amount","updatedAt") VALUES (md5(sale_id || ':0'),sale_id,0,snap."saleDate"::date,snap."totalValue" - snap."installmentBalance",CURRENT_TIMESTAMP);
    END IF;
    FOR i IN 1..n LOOP
      INSERT INTO "PaymentInstallment" ("id","saleId","installmentNumber","dueDate","amount","updatedAt") VALUES (md5(sale_id || ':' || i),sale_id,i,(snap."firstInstallmentDate" + make_interval(months => i-1))::date,CASE WHEN i = n THEN last_amount ELSE snap."installmentValue" END,CURRENT_TIMESTAMP);
    END LOOP;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Backfill só insere tabelas financeiras. Não altera Sale/Snapshot/Unit/Document.
SELECT initialize_sale_finance("id") FROM "Sale" WHERE "status" = 'COMPLETED';

CREATE FUNCTION initialize_finance_trigger() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'SaleSnapshot' THEN PERFORM initialize_sale_finance(NEW."saleId");
  ELSIF NEW."status" = 'COMPLETED' AND OLD."status" <> 'COMPLETED' THEN PERFORM initialize_sale_finance(NEW."id"); END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "snapshot_initializes_finance" AFTER INSERT ON "SaleSnapshot" FOR EACH ROW EXECUTE FUNCTION initialize_finance_trigger();
CREATE TRIGGER "sale_completion_initializes_finance" AFTER UPDATE OF "status" ON "Sale" FOR EACH ROW EXECUTE FUNCTION initialize_finance_trigger();

CREATE FUNCTION assert_finance_schedule() RETURNS trigger AS $$
DECLARE sale_id TEXT; snap "SaleSnapshot"%ROWTYPE; expected_count INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'Sale' THEN sale_id := NEW."id"; ELSE sale_id := NEW."saleId"; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Sale" WHERE "id" = sale_id AND "status" = 'COMPLETED') THEN RETURN NULL; END IF;
  SELECT * INTO snap FROM "SaleSnapshot" WHERE "saleId" = sale_id;
  expected_count := CASE WHEN snap."installmentBalance" = 0 THEN 1 ELSE snap."installmentCount" + CASE WHEN snap."totalValue" > snap."installmentBalance" THEN 1 ELSE 0 END END;
  IF NOT EXISTS (SELECT 1 FROM "SaleFinancialPlan" WHERE "saleId" = sale_id AND "plannedAmount" = snap."totalValue") OR
    (SELECT count(*) FROM "PaymentInstallment" WHERE "saleId" = sale_id AND "status" <> 'CANCELLED') <> expected_count OR
    (SELECT COALESCE(sum("amount"),0) FROM "PaymentInstallment" WHERE "saleId" = sale_id AND "status" <> 'CANCELLED') <> snap."totalValue" THEN RAISE EXCEPTION 'Receivables must cover exactly the frozen sale total'; END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "installment_schedule_integrity" AFTER INSERT OR UPDATE ON "PaymentInstallment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_finance_schedule();
CREATE CONSTRAINT TRIGGER "sale_schedule_integrity" AFTER INSERT OR UPDATE ON "Sale" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_finance_schedule();

CREATE FUNCTION protect_financial_history() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Financial plan and receipt audit are immutable'; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "financial_plan_immutable" BEFORE UPDATE OR DELETE ON "SaleFinancialPlan" FOR EACH ROW EXECUTE FUNCTION protect_financial_history();
CREATE TRIGGER "receipt_event_immutable" BEFORE UPDATE OR DELETE ON "PaymentReceiptEvent" FOR EACH ROW EXECUTE FUNCTION protect_financial_history();

CREATE FUNCTION receipt_change_guard() RETURNS trigger AS $$
DECLARE actor TEXT; reason_value TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Installments cannot be deleted'; END IF;
  IF (to_jsonb(NEW) - 'status' - 'paidAt' - 'updatedAt') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'paidAt' - 'updatedAt') THEN RAISE EXCEPTION 'Installment schedule is immutable'; END IF;
  IF NEW."status" = OLD."status" AND NEW."paidAt" IS NOT DISTINCT FROM OLD."paidAt" THEN RETURN NEW; END IF;
  actor := current_setting('app.receipt_admin', true); reason_value := NULLIF(trim(current_setting('app.receipt_reason', true)), '');
  IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM "Admin" WHERE "id" = actor AND "active") THEN RAISE EXCEPTION 'Receipt changes require an active admin'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Sale" WHERE "id" = NEW."saleId" AND "status" = 'COMPLETED') THEN RAISE EXCEPTION 'Receipt changes require a valid completed sale'; END IF;
  IF OLD."status" = 'PENDING' AND NEW."status" = 'PAID' AND NEW."paidAt" IS NOT NULL THEN
    INSERT INTO "PaymentReceiptEvent" ("id","installmentId","adminId","action","paidAt") VALUES (gen_random_uuid()::text,NEW."id",actor,'PAID',NEW."paidAt");
  ELSIF OLD."status" = 'PAID' AND NEW."status" = 'PENDING' AND NEW."paidAt" IS NULL AND reason_value IS NOT NULL THEN
    INSERT INTO "PaymentReceiptEvent" ("id","installmentId","adminId","action","paidAt","reason") VALUES (gen_random_uuid()::text,NEW."id",actor,'REVERSED',OLD."paidAt",reason_value);
  ELSE RAISE EXCEPTION 'Invalid receipt transition or missing reversal reason'; END IF;
  NEW."updatedAt" := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "receipt_changes_audited" BEFORE UPDATE OR DELETE ON "PaymentInstallment" FOR EACH ROW EXECUTE FUNCTION receipt_change_guard();
COMMIT;
