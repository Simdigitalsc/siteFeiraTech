BEGIN;
CREATE TABLE "TermRevision" (
  "id" TEXT PRIMARY KEY, "saleId" TEXT NOT NULL, "orderId" TEXT, "number" INTEGER NOT NULL,
  "actorAdminId" TEXT NOT NULL, "actorName" TEXT NOT NULL,
  "representativeId" TEXT NOT NULL, "witnessId" TEXT NOT NULL, "reason" TEXT NOT NULL,
  "inputHash" VARCHAR(64) NOT NULL, "snapshot" JSONB NOT NULL, "schedule" JSONB NOT NULL,
  "paymentChanged" BOOLEAN NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TermRevision_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TermRevision_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SaleOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TermRevision_actorAdminId_fkey" FOREIGN KEY ("actorAdminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TermRevision_representativeId_fkey" FOREIGN KEY ("representativeId") REFERENCES "AuthorizedPerson"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "TermRevision_witnessId_fkey" FOREIGN KEY ("witnessId") REFERENCES "AuthorizedPerson"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "revision_fields_valid" CHECK ("number">=2 AND length(trim("reason")) BETWEEN 5 AND 1000 AND "inputHash" ~ '^[a-f0-9]{64}$' AND "representativeId"<>"witnessId" AND jsonb_typeof("schedule")='array' AND jsonb_array_length("schedule")>0)
);
CREATE UNIQUE INDEX "TermRevision_saleId_number_key" ON "TermRevision"("saleId","number");
CREATE INDEX "TermRevision_orderId_number_idx" ON "TermRevision"("orderId","number");
CREATE INDEX "TermRevision_actorAdminId_createdAt_idx" ON "TermRevision"("actorAdminId","createdAt");
CREATE TABLE "SalePaymentRevision" (
  "id" TEXT PRIMARY KEY, "saleId" TEXT NOT NULL, "termRevisionId" TEXT NOT NULL, "version" INTEGER NOT NULL,
  "paymentMethod" "PaymentMethod" NOT NULL, "schedule" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalePaymentRevision_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalePaymentRevision_termRevisionId_fkey" FOREIGN KEY ("termRevisionId") REFERENCES "TermRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "revision_schedule_valid" CHECK (jsonb_typeof("schedule")='array' AND jsonb_array_length("schedule")>0)
);
CREATE UNIQUE INDEX "SalePaymentRevision_saleId_version_key" ON "SalePaymentRevision"("saleId","version");
CREATE UNIQUE INDEX "SalePaymentRevision_saleId_termRevisionId_key" ON "SalePaymentRevision"("saleId","termRevisionId");
ALTER TABLE "PaymentInstallment" ADD COLUMN "planRevisionId" TEXT REFERENCES "SalePaymentRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
DROP INDEX "PaymentInstallment_saleId_installmentNumber_key";
CREATE INDEX "PaymentInstallment_saleId_installmentNumber_idx" ON "PaymentInstallment"("saleId","installmentNumber");
CREATE UNIQUE INDEX "original_installment_unique" ON "PaymentInstallment"("saleId","installmentNumber") WHERE "planRevisionId" IS NULL;
CREATE UNIQUE INDEX "PaymentInstallment_planRevisionId_installmentNumber_key" ON "PaymentInstallment"("planRevisionId","installmentNumber");
ALTER TABLE "SaleDocument" ADD COLUMN "termRevisionId" TEXT REFERENCES "TermRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "SaleDocument_termRevisionId_idx" ON "SaleDocument"("termRevisionId");
CREATE TRIGGER "term_revision_immutable" BEFORE UPDATE OR DELETE ON "TermRevision" FOR EACH ROW EXECUTE FUNCTION reject_snapshot_mutation();
CREATE TRIGGER "term_revision_no_truncate" BEFORE TRUNCATE ON "TermRevision" FOR EACH STATEMENT EXECUTE FUNCTION reject_snapshot_mutation();
CREATE TRIGGER "payment_revision_immutable" BEFORE UPDATE OR DELETE ON "SalePaymentRevision" FOR EACH ROW EXECUTE FUNCTION protect_financial_history();
CREATE TRIGGER "payment_revision_no_truncate" BEFORE TRUNCATE ON "SalePaymentRevision" FOR EACH STATEMENT EXECUTE FUNCTION reject_snapshot_mutation();

CREATE FUNCTION active_payment_revision(sale_id TEXT) RETURNS TEXT AS $$
  SELECT "id" FROM "SalePaymentRevision" WHERE "saleId"=sale_id ORDER BY "version" DESC LIMIT 1;
$$ LANGUAGE SQL STABLE;

CREATE FUNCTION assert_term_revision_source() RETURNS trigger AS $$
DECLARE s "Sale"%ROWTYPE; expected INTEGER;
BEGIN
  SELECT * INTO s FROM "Sale" WHERE "id"=NEW."saleId";
  IF s."orderId" IS NULL THEN PERFORM "id" FROM "Sale" WHERE "id"=s."id" FOR UPDATE;
  ELSE PERFORM "id" FROM "SaleOrder" WHERE "id"=s."orderId" FOR UPDATE; END IF;
  IF s."status"<>'COMPLETED' OR s."orderId" IS DISTINCT FROM NEW."orderId" OR
    (NEW."orderId" IS NOT NULL AND NEW."saleId"<>(SELECT "id" FROM "Sale" WHERE "orderId"=NEW."orderId" ORDER BY "number" LIMIT 1)) THEN
    RAISE EXCEPTION 'Revision requires completed canonical sale';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "Admin" WHERE "id"=NEW."actorAdminId" AND "active") OR
    (SELECT count(*) FROM "AuthorizedPerson" WHERE "id" IN (NEW."representativeId",NEW."witnessId") AND "active")<>2 THEN
    RAISE EXCEPTION 'Revision requires active administrator and distinct active people';
  END IF;
  SELECT coalesce(max("number"),1)+1 INTO expected FROM "TermRevision" WHERE "saleId"=NEW."saleId";
  IF NEW."number"<>expected THEN RAISE EXCEPTION 'Revision version is stale'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "term_revision_source" BEFORE INSERT ON "TermRevision" FOR EACH ROW EXECUTE FUNCTION assert_term_revision_source();

CREATE FUNCTION assert_payment_revision_source() RETURNS trigger AS $$
DECLARE r "TermRevision"%ROWTYPE; s "Sale"%ROWTYPE; previous_id TEXT;
BEGIN
  SELECT * INTO r FROM "TermRevision" WHERE "id"=NEW."termRevisionId";
  SELECT * INTO s FROM "Sale" WHERE "id"=NEW."saleId";
  IF NOT r."paymentChanged" OR NEW."version"<>r."number" OR s."status"<>'COMPLETED' OR
    (r."orderId" IS NULL AND s."id"<>r."saleId") OR (r."orderId" IS NOT NULL AND s."orderId" IS DISTINCT FROM r."orderId") OR
    NEW."paymentMethod"::TEXT<>r."snapshot"->'header'->>'paymentMethod' THEN RAISE EXCEPTION 'Payment revision scope mismatch'; END IF;
  previous_id := active_payment_revision(s."id");
  IF EXISTS (SELECT 1 FROM "PaymentInstallment" WHERE "saleId"=s."id" AND "planRevisionId" IS NOT DISTINCT FROM previous_id AND "status"='PAID') THEN
    RAISE EXCEPTION 'Payment revision cannot replace received installments';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "payment_revision_source" BEFORE INSERT ON "SalePaymentRevision" FOR EACH ROW EXECUTE FUNCTION assert_payment_revision_source();

CREATE FUNCTION validate_payment_revision(plan_id TEXT) RETURNS void AS $$
DECLARE p "SalePaymentRevision"%ROWTYPE; expected NUMERIC;
BEGIN
  SELECT * INTO p FROM "SalePaymentRevision" WHERE "id"=plan_id;
  SELECT "totalValue" INTO expected FROM "SaleSnapshot" WHERE "saleId"=p."saleId";
  IF expected IS NULL OR (SELECT count(*) FROM "PaymentInstallment" WHERE "planRevisionId"=plan_id)<>jsonb_array_length(p."schedule") OR
    (SELECT coalesce(sum("amount"),0) FROM "PaymentInstallment" WHERE "planRevisionId"=plan_id AND "status"<>'CANCELLED')<>expected OR
    EXISTS (SELECT 1 FROM "PaymentInstallment" WHERE "planRevisionId"=plan_id AND "saleId"<>p."saleId") OR
    EXISTS (SELECT 1 FROM jsonb_array_elements(p."schedule") entry WHERE NOT EXISTS (
      SELECT 1 FROM "PaymentInstallment" i WHERE i."planRevisionId"=plan_id AND i."installmentNumber"=(entry->>'number')::INTEGER AND i."dueDate"=(entry->>'dueDate')::DATE AND i."amount"=(entry->>'amount')::NUMERIC
    )) THEN RAISE EXCEPTION 'Revised receivables must cover exactly the original sale total and frozen schedule'; END IF;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION assert_finance_schedule() RETURNS trigger AS $$
DECLARE sale_id TEXT; snap "SaleSnapshot"%ROWTYPE; expected_count INTEGER;
BEGIN
  IF TG_TABLE_NAME='PaymentInstallment' THEN
    IF NEW."planRevisionId" IS NOT NULL THEN PERFORM validate_payment_revision(NEW."planRevisionId"); RETURN NULL; END IF;
  END IF;
  IF TG_TABLE_NAME='Sale' THEN sale_id:=NEW."id"; ELSE sale_id:=NEW."saleId"; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Sale" WHERE "id"=sale_id AND "status"='COMPLETED') THEN RETURN NULL; END IF;
  SELECT * INTO snap FROM "SaleSnapshot" WHERE "saleId"=sale_id;
  expected_count:=CASE WHEN snap."installmentBalance"=0 THEN 1 ELSE snap."installmentCount"+CASE WHEN snap."totalValue">snap."installmentBalance" THEN 1 ELSE 0 END END;
  IF NOT EXISTS (SELECT 1 FROM "SaleFinancialPlan" WHERE "saleId"=sale_id AND "plannedAmount"=snap."totalValue") OR
    (SELECT count(*) FROM "PaymentInstallment" WHERE "saleId"=sale_id AND "planRevisionId" IS NULL AND "status"<>'CANCELLED')<>expected_count OR
    (SELECT coalesce(sum("amount"),0) FROM "PaymentInstallment" WHERE "saleId"=sale_id AND "planRevisionId" IS NULL AND "status"<>'CANCELLED')<>snap."totalValue" THEN RAISE EXCEPTION 'Receivables must cover exactly the frozen sale total'; END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE FUNCTION check_payment_revision() RETURNS trigger AS $$
BEGIN PERFORM validate_payment_revision(NEW."id"); RETURN NULL; END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "payment_revision_integrity" AFTER INSERT ON "SalePaymentRevision" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_payment_revision();

CREATE FUNCTION validate_term_revision(revision_id TEXT) RETURNS void AS $$
DECLARE r "TermRevision"%ROWTYPE; original_total NUMERIC; sale_count INTEGER;
BEGIN
  SELECT * INTO r FROM "TermRevision" WHERE "id"=revision_id;
  IF r."orderId" IS NULL THEN SELECT "totalValue",1 INTO original_total,sale_count FROM "SaleSnapshot" WHERE "saleId"=r."saleId";
  ELSE SELECT sum("totalValue"),count(*) INTO original_total,sale_count FROM "Sale" WHERE "orderId"=r."orderId"; END IF;
  IF (r."snapshot"->'header'->>'totalValue')::NUMERIC<>original_total OR
    jsonb_array_length(r."snapshot"->'items')<>sale_count OR
    NOT EXISTS (SELECT 1 FROM "SaleDocument" WHERE "termRevisionId"=revision_id AND "type"='PURCHASE_TERM' AND "saleId"=r."saleId" AND "orderId" IS NOT DISTINCT FROM r."orderId") THEN
    RAISE EXCEPTION 'Term revision requires unchanged total, equipment and private PDF';
  END IF;
  IF r."paymentChanged" THEN
    IF (SELECT count(*) FROM "SalePaymentRevision" WHERE "termRevisionId"=revision_id)<>sale_count OR
      EXISTS (SELECT 1 FROM jsonb_array_elements(r."schedule") entry WHERE
        (SELECT coalesce(sum(i."amount"),0) FROM "PaymentInstallment" i JOIN "SalePaymentRevision" p ON p."id"=i."planRevisionId" WHERE p."termRevisionId"=revision_id AND i."installmentNumber"=(entry->>'number')::INTEGER AND i."dueDate"=(entry->>'dueDate')::DATE)<>(entry->>'amount')::NUMERIC
      ) THEN RAISE EXCEPTION 'Revised order schedule must match all equipment allocations'; END IF;
  ELSIF EXISTS (SELECT 1 FROM "SalePaymentRevision" WHERE "termRevisionId"=revision_id) THEN RAISE EXCEPTION 'Unchanged payment cannot replace financial plan'; END IF;
END;
$$ LANGUAGE plpgsql;
CREATE FUNCTION check_term_revision() RETURNS trigger AS $$
BEGIN PERFORM validate_term_revision(NEW."id"); RETURN NULL; END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "term_revision_integrity" AFTER INSERT ON "TermRevision" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_term_revision();

CREATE FUNCTION assert_revision_document() RETURNS trigger AS $$
BEGIN
  IF NEW."termRevisionId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "TermRevision" r WHERE r."id"=NEW."termRevisionId" AND r."saleId"=NEW."saleId" AND r."orderId" IS NOT DISTINCT FROM NEW."orderId") THEN RAISE EXCEPTION 'Revision document ownership mismatch'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "revision_document_owner" BEFORE INSERT ON "SaleDocument" FOR EACH ROW EXECUTE FUNCTION assert_revision_document();
CREATE FUNCTION protect_revision_document() RETURNS trigger AS $$
BEGIN
  IF OLD."termRevisionId" IS NOT NULL OR (TG_OP='UPDATE' AND NEW."termRevisionId" IS DISTINCT FROM OLD."termRevisionId") THEN RAISE EXCEPTION 'Revision document is immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "revision_document_immutable" BEFORE UPDATE OR DELETE ON "SaleDocument" FOR EACH ROW EXECUTE FUNCTION protect_revision_document();

-- A auditoria de recebimentos permanece intacta. Só o cronograma vigente aceita baixa.
CREATE OR REPLACE FUNCTION receipt_change_guard() RETURNS trigger AS $$
DECLARE actor TEXT; reason_value TEXT; order_id TEXT;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Installments cannot be deleted'; END IF;
  IF (to_jsonb(NEW)-'status'-'paidAt'-'updatedAt') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'paidAt'-'updatedAt') THEN RAISE EXCEPTION 'Installment schedule is immutable'; END IF;
  IF NEW."status"=OLD."status" AND NEW."paidAt" IS NOT DISTINCT FROM OLD."paidAt" THEN RETURN NEW; END IF;
  SELECT "orderId" INTO order_id FROM "Sale" WHERE "id"=NEW."saleId";
  IF order_id IS NULL THEN PERFORM "id" FROM "Sale" WHERE "id"=NEW."saleId" FOR UPDATE;
  ELSE PERFORM "id" FROM "SaleOrder" WHERE "id"=order_id FOR UPDATE; END IF;
  IF NEW."planRevisionId" IS DISTINCT FROM active_payment_revision(NEW."saleId") THEN RAISE EXCEPTION 'Superseded installment schedule cannot receive payments'; END IF;
  actor:=current_setting('app.receipt_admin',true); reason_value:=NULLIF(trim(current_setting('app.receipt_reason',true)),'');
  IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM "Admin" WHERE "id"=actor AND "active") THEN RAISE EXCEPTION 'Receipt changes require an active admin'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Sale" WHERE "id"=NEW."saleId" AND "status"='COMPLETED') THEN RAISE EXCEPTION 'Receipt changes require a valid completed sale'; END IF;
  IF OLD."status"='PENDING' AND NEW."status"='PAID' AND NEW."paidAt" IS NOT NULL THEN
    INSERT INTO "PaymentReceiptEvent" ("id","installmentId","adminId","action","paidAt") VALUES (gen_random_uuid()::TEXT,NEW."id",actor,'PAID',NEW."paidAt");
  ELSIF OLD."status"='PAID' AND NEW."status"='PENDING' AND NEW."paidAt" IS NULL AND reason_value IS NOT NULL THEN
    INSERT INTO "PaymentReceiptEvent" ("id","installmentId","adminId","action","paidAt","reason") VALUES (gen_random_uuid()::TEXT,NEW."id",actor,'REVERSED',OLD."paidAt",reason_value);
  ELSE RAISE EXCEPTION 'Invalid receipt transition or missing reversal reason'; END IF;
  NEW."updatedAt":=CURRENT_TIMESTAMP; RETURN NEW;
END;
$$ LANGUAGE plpgsql;
COMMIT;
