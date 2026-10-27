-- Regras que não são expressáveis apenas no schema Prisma.
ALTER TABLE "Product" ADD CONSTRAINT "product_price_nonnegative" CHECK ("price" >= 0);
ALTER TABLE "ProductImage" ADD CONSTRAINT "image_position_nonnegative" CHECK ("position" >= 0);
ALTER TABLE "Collaborator" ADD CONSTRAINT "collaborator_cpf_digits" CHECK ("cpf" ~ '^[0-9]{11}$');
ALTER TABLE "AuthorizedPerson" ADD CONSTRAINT "authorized_cpf_digits" CHECK ("cpf" ~ '^[0-9]{11}$');
ALTER TABLE "Admin" ADD CONSTRAINT "admin_email_normalized" CHECK ("email" = lower(trim("email")));
ALTER TABLE "Collaborator" ADD CONSTRAINT "collaborator_email_normalized" CHECK ("email" = lower(trim("email")));
ALTER TABLE "Session" ADD CONSTRAINT "session_owner_matches_role" CHECK (
  ("role" = 'ADMIN' AND "adminId" IS NOT NULL AND "collaboratorId" IS NULL) OR
  ("role" = 'COLLABORATOR' AND "collaboratorId" IS NOT NULL AND "adminId" IS NULL)
);
ALTER TABLE "Sale" ADD CONSTRAINT "distinct_witnesses" CHECK ("witness1Id" IS NULL OR "witness2Id" IS NULL OR "witness1Id" <> "witness2Id");
ALTER TABLE "Sale" ADD CONSTRAINT "sale_financial_values" CHECK (
  "totalValue" >= 0 AND "installmentBalance" >= 0 AND "installmentBalance" <= "totalValue" AND
  (("installmentBalance" = 0 AND "installmentCount" = 0 AND "installmentValue" = 0 AND "firstInstallmentDate" IS NULL) OR
   ("installmentBalance" > 0 AND "installmentCount" > 0 AND "installmentValue" > 0 AND "firstInstallmentDate" IS NOT NULL))
);
ALTER TABLE "SaleSnapshot" ADD CONSTRAINT "snapshot_distinct_witnesses" CHECK ("witness1Cpf" <> "witness2Cpf");
ALTER TABLE "SaleSnapshot" ADD CONSTRAINT "snapshot_financial_values" CHECK (
  "totalValue" >= 0 AND "installmentBalance" >= 0 AND "installmentBalance" <= "totalValue" AND
  (("installmentBalance" = 0 AND "installmentCount" = 0 AND "installmentValue" = 0 AND "firstInstallmentDate" IS NULL) OR
   ("installmentBalance" > 0 AND "installmentCount" > 0 AND "installmentValue" > 0 AND "firstInstallmentDate" IS NOT NULL))
);
ALTER TABLE "SaleDocument" ADD CONSTRAINT "document_positive_size" CHECK ("sizeBytes" > 0);
ALTER TABLE "SaleDocument" ADD CONSTRAINT "document_pdf_type" CHECK ("mimeType" = 'application/pdf');
ALTER TABLE "SaleDocument" ADD CONSTRAINT "document_sha256_format" CHECK ("sha256" ~ '^[a-f0-9]{64}$');

-- Uma unidade pode ter rascunhos/cancelamentos, mas só uma venda concluída.
CREATE UNIQUE INDEX "one_completed_sale_per_unit" ON "Sale" ("equipmentUnitId") WHERE "status" = 'COMPLETED';

CREATE FUNCTION reject_snapshot_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'SaleSnapshot is immutable; snapshots cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "immutable_sale_snapshot" BEFORE UPDATE OR DELETE ON "SaleSnapshot"
FOR EACH ROW EXECUTE FUNCTION reject_snapshot_mutation();

CREATE FUNCTION protect_frozen_sale() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "SaleSnapshot" WHERE "saleId" = OLD."id") AND
     (to_jsonb(NEW) - 'updatedAt' - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'updatedAt' - 'status') THEN
    RAISE EXCEPTION 'Sale with snapshot cannot change its source references or financial data';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "protect_frozen_sale" BEFORE UPDATE ON "Sale"
FOR EACH ROW EXECUTE FUNCTION protect_frozen_sale();

-- A futura finalização deve criar snapshot e marcar unidade como SOLD na mesma transação.
-- O trigger é adiado até o COMMIT para permitir ambas as escritas atômicas.
CREATE FUNCTION assert_completed_sale() RETURNS trigger AS $$
DECLARE current_sale "Sale"%ROWTYPE;
BEGIN
  SELECT * INTO current_sale FROM "Sale" WHERE "id" = NEW."id";
  IF current_sale."status" = 'COMPLETED' THEN
    IF current_sale."representativeId" IS NULL OR current_sale."witness1Id" IS NULL OR current_sale."witness2Id" IS NULL THEN
      RAISE EXCEPTION 'Completed sale requires representative and two witnesses';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM "SaleSnapshot" WHERE "saleId" = current_sale."id") THEN
      RAISE EXCEPTION 'Completed sale requires immutable snapshot';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM "EquipmentUnit" WHERE "id" = current_sale."equipmentUnitId" AND "status" = 'SOLD') THEN
      RAISE EXCEPTION 'Completed sale requires a SOLD equipment unit';
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "completed_sale_integrity" AFTER INSERT OR UPDATE ON "Sale"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_completed_sale();

CREATE FUNCTION assert_sold_unit() RETURNS trigger AS $$
BEGIN
  IF NEW."status" <> 'SOLD' AND EXISTS (SELECT 1 FROM "Sale" WHERE "equipmentUnitId" = NEW."id" AND "status" = 'COMPLETED') THEN
    RAISE EXCEPTION 'Unit linked to a completed sale must remain SOLD';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "sold_unit_integrity" BEFORE UPDATE OF "status" ON "EquipmentUnit"
FOR EACH ROW EXECUTE FUNCTION assert_sold_unit();

CREATE FUNCTION assert_document_snapshot() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "SaleSnapshot" WHERE "saleId" = NEW."saleId") THEN
    RAISE EXCEPTION 'Sale document requires an immutable snapshot';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "document_requires_snapshot" BEFORE INSERT OR UPDATE OF "saleId" ON "SaleDocument"
FOR EACH ROW EXECUTE FUNCTION assert_document_snapshot();
