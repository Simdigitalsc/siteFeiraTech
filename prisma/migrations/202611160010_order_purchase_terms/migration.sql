BEGIN;
CREATE TABLE "SaleOrder" (
  "id" TEXT PRIMARY KEY, "requestId" TEXT NOT NULL, "adminId" TEXT NOT NULL,
  "input" JSONB NOT NULL, "sourceHash" VARCHAR(64) NOT NULL, "snapshot" JSONB,
  "expiresAt" TIMESTAMP(3) NOT NULL, "confirmedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SaleOrder_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleOrder_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "order_snapshot_confirmation" CHECK (("confirmedAt" IS NULL AND "snapshot" IS NULL) OR ("confirmedAt" IS NOT NULL AND "snapshot" IS NOT NULL))
);
CREATE INDEX "SaleOrder_requestId_idx" ON "SaleOrder"("requestId");
CREATE INDEX "SaleOrder_expiresAt_idx" ON "SaleOrder"("expiresAt");
CREATE UNIQUE INDEX "one_confirmed_order_per_request" ON "SaleOrder"("requestId") WHERE "confirmedAt" IS NOT NULL;
ALTER TABLE "Sale" ADD COLUMN "orderId" TEXT REFERENCES "SaleOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SaleDocument" ADD COLUMN "orderId" TEXT REFERENCES "SaleOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Sale_orderId_idx" ON "Sale"("orderId");
CREATE INDEX "SaleDocument_orderId_type_idx" ON "SaleDocument"("orderId", "type");
CREATE TRIGGER "confirmed_order_immutable" BEFORE UPDATE OR DELETE ON "SaleOrder" FOR EACH ROW EXECUTE FUNCTION protect_confirmed_conversion();
CREATE TRIGGER "orders_no_truncate" BEFORE TRUNCATE ON "SaleOrder" FOR EACH STATEMENT EXECUTE FUNCTION reject_snapshot_mutation();

-- Os snapshots v1/v2 não são reescritos. No v3, valores são rateios por unidade
-- e o cronograma exato fica no cabeçalho imutável do pedido, com parcelas de zero
-- centavos permitidas no rateio (a parcela global permanece positiva).
ALTER TABLE "Sale" DROP CONSTRAINT "sale_financial_values", DROP CONSTRAINT "sale_last_installment";
ALTER TABLE "Sale" ADD CONSTRAINT "sale_financial_values" CHECK (
  "totalValue" >= 0 AND "installmentBalance" >= 0 AND "installmentBalance" <= "totalValue" AND
  (("installmentBalance" = 0 AND "installmentCount" = 0 AND "installmentValue" = 0 AND "firstInstallmentDate" IS NULL) OR
   ("installmentBalance" > 0 AND "installmentCount" > 0 AND "firstInstallmentDate" IS NOT NULL AND
    ("installmentValue" > 0 OR ("orderId" IS NOT NULL AND "installmentValue" = 0))))
);
ALTER TABLE "Sale" ADD CONSTRAINT "sale_last_installment" CHECK (
  "lastInstallmentValue" IS NULL OR
  ("orderId" IS NOT NULL AND "lastInstallmentValue" >= 0 AND "installmentCount" >= 1) OR
  ("installmentCount" >= 1 AND "lastInstallmentValue" > 0 AND
   "installmentValue" * ("installmentCount" - 1) + "lastInstallmentValue" = "installmentBalance" AND
   abs("lastInstallmentValue" - "installmentValue") <= ("installmentCount" - 1) * 0.01)
);
ALTER TABLE "SaleSnapshot" DROP CONSTRAINT "snapshot_financial_values", DROP CONSTRAINT "snapshot_v2_installments";
ALTER TABLE "SaleSnapshot" ADD CONSTRAINT "snapshot_financial_values" CHECK (
  "totalValue" >= 0 AND "installmentBalance" >= 0 AND "installmentBalance" <= "totalValue" AND
  (("installmentBalance" = 0 AND "installmentCount" = 0 AND "installmentValue" = 0 AND "firstInstallmentDate" IS NULL) OR
   ("installmentBalance" > 0 AND "installmentCount" > 0 AND "firstInstallmentDate" IS NOT NULL AND
    ("installmentValue" > 0 OR ("version" = 3 AND "installmentValue" = 0))))
);
ALTER TABLE "SaleSnapshot" ADD CONSTRAINT "snapshot_v2_installments" CHECK (
  "version" < 2 OR
  ("installmentBalance" = 0 AND "lastInstallmentValue" IS NULL) OR
  ("version" = 3 AND "installmentBalance" > 0 AND "lastInstallmentValue" >= 0) OR
  ("installmentBalance" > 0 AND "lastInstallmentValue" IS NOT NULL AND "lastInstallmentValue" > 0 AND
   "installmentValue" * ("installmentCount" - 1) + "lastInstallmentValue" = "installmentBalance" AND
   abs("lastInstallmentValue" - "installmentValue") <= ("installmentCount" - 1) * 0.01)
);

ALTER FUNCTION initialize_sale_finance(TEXT) RENAME TO initialize_legacy_sale_finance;
CREATE FUNCTION initialize_sale_finance(sale_id TEXT) RETURNS void AS $$
DECLARE s "Sale"%ROWTYPE; snap "SaleSnapshot"%ROWTYPE; o "SaleOrder"%ROWTYPE;
DECLARE selected JSONB; schedule JSONB; idx INTEGER; i INTEGER; value NUMERIC;
BEGIN
  SELECT * INTO s FROM "Sale" WHERE "id" = sale_id;
  IF s."orderId" IS NULL THEN
    IF EXISTS (SELECT 1 FROM "SaleSnapshot" WHERE "saleId" = sale_id AND "version" = 3) THEN RAISE EXCEPTION 'Order snapshot requires order'; END IF;
    PERFORM initialize_legacy_sale_finance(sale_id); RETURN;
  END IF;
  SELECT * INTO snap FROM "SaleSnapshot" WHERE "saleId" = sale_id;
  SELECT * INTO o FROM "SaleOrder" WHERE "id" = s."orderId";
  IF snap."version" <> 3 THEN RAISE EXCEPTION 'Order requires version 3 snapshot'; END IF;
  SELECT entry.value, (entry.ordinality-1)::INTEGER INTO selected, idx
    FROM jsonb_array_elements(o."input"->'selection'->'units') WITH ORDINALITY entry
    WHERE entry.value->>'equipmentUnitId' = s."equipmentUnitId";
  schedule := o."input"->'allocation'->idx;
  IF selected IS NULL OR (selected->>'totalValue')::NUMERIC <> snap."totalValue" THEN RAISE EXCEPTION 'Order unit allocation mismatch'; END IF;
  INSERT INTO "SaleFinancialPlan" ("saleId","productId","category","plannedAmount")
    SELECT sale_id,u."productId",p."category",snap."totalValue" FROM "EquipmentUnit" u JOIN "Product" p ON p."id"=u."productId" WHERE u."id"=s."equipmentUnitId" ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  IF snap."installmentCount" = 0 THEN
    INSERT INTO "PaymentInstallment" ("id","saleId","installmentNumber","dueDate","amount","updatedAt") VALUES (md5(sale_id||':1'),sale_id,1,snap."saleDate"::date,snap."totalValue",CURRENT_TIMESTAMP);
  ELSE
    IF jsonb_array_length(schedule) <> snap."installmentCount" THEN RAISE EXCEPTION 'Order allocation count mismatch'; END IF;
    FOR i IN 1..snap."installmentCount" LOOP
      value := (schedule->>(i-1))::NUMERIC;
      INSERT INTO "PaymentInstallment" ("id","saleId","installmentNumber","dueDate","amount","updatedAt") VALUES
        (md5(sale_id||':'||i),sale_id,i,(snap."firstInstallmentDate" + make_interval(months=>i-1))::date,value,CURRENT_TIMESTAMP);
    END LOOP;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION validate_sale_order(order_id TEXT) RETURNS void AS $$
DECLARE o "SaleOrder"%ROWTYPE; r "PurchaseRequest"%ROWTYPE;
BEGIN
  SELECT * INTO o FROM "SaleOrder" WHERE "id"=order_id;
  IF o."confirmedAt" IS NULL THEN RETURN; END IF;
  SELECT * INTO r FROM "PurchaseRequest" WHERE "id"=o."requestId";
  IF r."status" <> 'APPROVED' OR r."completedAt" IS NULL OR
    (SELECT count(*) FROM "Sale" WHERE "orderId"=order_id) <> (SELECT sum("quantity") FROM "PurchaseRequestItem" WHERE "requestId"=r."id") OR
    (SELECT sum("totalValue") FROM "Sale" WHERE "orderId"=order_id) <> (o."snapshot"->'payment'->>'total')::NUMERIC THEN
    RAISE EXCEPTION 'Order requires complete approved request and coherent total';
  END IF;
  IF EXISTS (SELECT 1 FROM "Sale" s JOIN "EquipmentUnit" u ON u."id"=s."equipmentUnitId"
    JOIN "PurchaseRequestItem" item ON item."id"=s."requestItemId" WHERE s."orderId"=order_id AND
    (item."requestId"<>r."id" OR s."collaboratorId"<>r."collaboratorId" OR item."productId"<>u."productId" OR
     s."status"<>'COMPLETED' OR u."status"<>'SOLD' OR s."requestUnitIndex">item."quantity" OR
     NOT EXISTS (SELECT 1 FROM "SaleSnapshot" WHERE "saleId"=s."id" AND "version"=3))) THEN
    RAISE EXCEPTION 'Order requires matching immutable sales and SOLD units';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "SaleDocument" d JOIN "Sale" s ON s."id"=d."saleId"
    WHERE d."orderId"=order_id AND s."orderId"=order_id AND d."type"='PURCHASE_TERM') THEN
    RAISE EXCEPTION 'Order requires private purchase term';
  END IF;
  PERFORM validate_request_completion(r."id");
END;
$$ LANGUAGE plpgsql;

ALTER FUNCTION validate_sale_conversion(TEXT) RENAME TO validate_legacy_sale_conversion;
CREATE FUNCTION validate_sale_conversion(conversion_id TEXT) RETURNS void AS $$
DECLARE order_id TEXT;
BEGIN
  SELECT "orderId" INTO order_id FROM "Sale" WHERE "conversionId"=conversion_id AND "orderId" IS NOT NULL LIMIT 1;
  IF order_id IS NULL THEN PERFORM validate_legacy_sale_conversion(conversion_id);
  ELSE PERFORM validate_sale_order(order_id); END IF;
END;
$$ LANGUAGE plpgsql;
CREATE FUNCTION check_sale_order() RETURNS trigger AS $$
BEGIN PERFORM validate_sale_order(NEW."id"); RETURN NULL; END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "order_integrity" AFTER INSERT OR UPDATE ON "SaleOrder" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_sale_order();
CREATE FUNCTION protect_order_document() RETURNS trigger AS $$
BEGIN
  IF OLD."orderId" IS NOT NULL THEN RAISE EXCEPTION 'Order document is immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "order_document_immutable" BEFORE UPDATE OR DELETE ON "SaleDocument" FOR EACH ROW EXECUTE FUNCTION protect_order_document();
CREATE FUNCTION assert_order_document_owner() RETURNS trigger AS $$
BEGIN
  IF NEW."orderId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sale" WHERE "id"=NEW."saleId" AND "orderId"=NEW."orderId") THEN
    RAISE EXCEPTION 'Order document must belong to a sale of the same order';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "order_document_owner" BEFORE INSERT OR UPDATE ON "SaleDocument" FOR EACH ROW EXECUTE FUNCTION assert_order_document_owner();
COMMIT;
