-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentMethod" ADD VALUE 'BOLETO';
ALTER TYPE "PaymentMethod" ADD VALUE 'OTHER';

-- AlterTable
ALTER TABLE "PurchaseRequest" ADD COLUMN     "completedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "conversionId" TEXT,
ADD COLUMN     "number" SERIAL NOT NULL,
ADD COLUMN     "requestItemId" TEXT,
ADD COLUMN     "requestUnitIndex" INTEGER;

-- AlterTable
ALTER TABLE "SaleSnapshot" ADD COLUMN     "companyCity" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "companyDocument" TEXT,
ADD COLUMN     "companyName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "companyState" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "termTemplateHash" VARCHAR(64);

-- CreateTable
CREATE TABLE "SaleConversion" (
    "id" TEXT NOT NULL,
    "requestItemId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "sourceHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleConversion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SaleConversion_requestItemId_idx" ON "SaleConversion"("requestItemId");

-- CreateIndex
CREATE INDEX "SaleConversion_expiresAt_idx" ON "SaleConversion"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Sale_number_key" ON "Sale"("number");

-- CreateIndex
CREATE INDEX "Sale_conversionId_idx" ON "Sale"("conversionId");

-- CreateIndex
CREATE UNIQUE INDEX "Sale_requestItemId_requestUnitIndex_key" ON "Sale"("requestItemId", "requestUnitIndex");

-- AddForeignKey
ALTER TABLE "SaleConversion" ADD CONSTRAINT "SaleConversion_requestItemId_fkey" FOREIGN KEY ("requestItemId") REFERENCES "PurchaseRequestItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleConversion" ADD CONSTRAINT "SaleConversion_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Só uma confirmação por item; cada slot representa uma unidade da quantidade solicitada.
CREATE UNIQUE INDEX "one_confirmed_conversion_per_item" ON "SaleConversion"("requestItemId") WHERE "confirmedAt" IS NOT NULL;
CREATE FUNCTION protect_confirmed_conversion() RETURNS trigger AS $$
BEGIN
  IF OLD."confirmedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'Confirmed conversion is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "confirmed_conversion_immutable" BEFORE UPDATE OR DELETE ON "SaleConversion"
FOR EACH ROW EXECUTE FUNCTION protect_confirmed_conversion();
ALTER TABLE "Sale" ADD CONSTRAINT "sale_conversion_fields" CHECK (
  ("conversionId" IS NULL AND "requestItemId" IS NULL AND "requestUnitIndex" IS NULL) OR
  ("conversionId" IS NOT NULL AND "requestItemId" IS NOT NULL AND "requestUnitIndex" > 0)
);
ALTER TABLE "Sale" ADD CONSTRAINT "conversion_distinct_people" CHECK (
  "conversionId" IS NULL OR ("representativeId" <> "witness1Id" AND "representativeId" <> "witness2Id" AND "witness1Id" <> "witness2Id")
);

-- A relação é verificada no COMMIT, permitindo Sale/snapshot/SOLD/documento na mesma transação.
CREATE FUNCTION assert_unit_has_completed_sale() RETURNS trigger AS $$
DECLARE unit_id TEXT;
BEGIN
  IF TG_TABLE_NAME = 'EquipmentUnit' THEN unit_id := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN unit_id := OLD."equipmentUnitId";
  ELSE unit_id := NEW."equipmentUnitId";
  END IF;
  IF EXISTS (SELECT 1 FROM "EquipmentUnit" WHERE "id" = unit_id AND "status" = 'SOLD') AND
     NOT EXISTS (SELECT 1 FROM "Sale" WHERE "equipmentUnitId" = unit_id AND "status" = 'COMPLETED') THEN
    RAISE EXCEPTION 'SOLD unit requires a completed sale';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "unit_requires_sale" AFTER INSERT OR UPDATE ON "EquipmentUnit"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_unit_has_completed_sale();
CREATE CONSTRAINT TRIGGER "sale_preserves_unit_link" AFTER INSERT OR UPDATE OR DELETE ON "Sale"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_unit_has_completed_sale();

CREATE FUNCTION validate_request_completion(request_id TEXT) RETURNS void AS $$
DECLARE current_request "PurchaseRequest"%ROWTYPE;
DECLARE all_converted BOOLEAN;
BEGIN
  SELECT * INTO current_request FROM "PurchaseRequest" WHERE "id" = request_id;
  SELECT EXISTS (SELECT 1 FROM "PurchaseRequestItem" WHERE "requestId" = request_id) AND NOT EXISTS (
    SELECT 1 FROM "PurchaseRequestItem" item WHERE item."requestId" = request_id AND
    (SELECT count(*) FROM "Sale" WHERE "requestItemId" = item."id" AND "status" = 'COMPLETED') <> item."quantity"
  ) INTO all_converted;
  IF current_request."completedAt" IS NOT NULL AND (NOT all_converted OR current_request."status" <> 'APPROVED') THEN
    RAISE EXCEPTION 'Request completion requires all item quantities sold and APPROVED status';
  END IF;
  IF EXISTS (SELECT 1 FROM "SaleConversion" c JOIN "PurchaseRequestItem" item ON item."id" = c."requestItemId" WHERE item."requestId" = request_id AND c."confirmedAt" IS NOT NULL) THEN
    IF current_request."status" <> 'APPROVED' OR (all_converted AND current_request."completedAt" IS NULL) THEN
      RAISE EXCEPTION 'Converted request must remain APPROVED with coherent completion';
    END IF;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION validate_sale_conversion(conversion_id TEXT) RETURNS void AS $$
DECLARE conversion "SaleConversion"%ROWTYPE;
DECLARE item "PurchaseRequestItem"%ROWTYPE;
DECLARE request "PurchaseRequest"%ROWTYPE;
BEGIN
  IF conversion_id IS NULL THEN RETURN; END IF;
  SELECT * INTO conversion FROM "SaleConversion" WHERE "id" = conversion_id;
  IF conversion."confirmedAt" IS NULL THEN RETURN; END IF;
  SELECT * INTO item FROM "PurchaseRequestItem" WHERE "id" = conversion."requestItemId";
  SELECT * INTO request FROM "PurchaseRequest" WHERE "id" = item."requestId";
  IF request."status" <> 'APPROVED' OR (SELECT count(*) FROM "Sale" WHERE "conversionId" = conversion_id) <> item."quantity" THEN
    RAISE EXCEPTION 'Conversion requires APPROVED request and exact quantity of sales';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "Sale" s JOIN "EquipmentUnit" u ON u."id" = s."equipmentUnitId"
    WHERE s."conversionId" = conversion_id AND (
      s."status" <> 'COMPLETED' OR s."requestItemId" <> item."id" OR s."collaboratorId" <> request."collaboratorId" OR
      s."requestUnitIndex" > item."quantity" OR u."productId" <> item."productId" OR u."status" <> 'SOLD' OR
      NOT EXISTS (SELECT 1 FROM "SaleSnapshot" snap WHERE snap."saleId" = s."id" AND snap."termTemplateHash" IS NOT NULL AND snap."companyName" <> '') OR
      NOT EXISTS (SELECT 1 FROM "SaleDocument" d WHERE d."saleId" = s."id" AND d."type" = 'PURCHASE_TERM')
    )
  ) THEN RAISE EXCEPTION 'Conversion sale requires matching unit, snapshot and purchase term'; END IF;
  PERFORM validate_request_completion(item."requestId");
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION check_sale_conversion() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'SaleConversion' THEN PERFORM validate_sale_conversion(NEW."id");
  ELSE
    IF NEW."conversionId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "SaleConversion" WHERE "id" = NEW."conversionId" AND "confirmedAt" IS NOT NULL) THEN
      RAISE EXCEPTION 'Converted sale requires confirmed conversion';
    END IF;
    PERFORM validate_sale_conversion(NEW."conversionId");
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "conversion_integrity" AFTER INSERT OR UPDATE ON "SaleConversion"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_sale_conversion();
CREATE CONSTRAINT TRIGGER "converted_sale_integrity" AFTER INSERT OR UPDATE ON "Sale"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_sale_conversion();

CREATE FUNCTION check_request_completion() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'PurchaseRequest' THEN PERFORM validate_request_completion(NEW."id");
  ELSE PERFORM validate_request_completion(NEW."requestId"); END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "request_completion_integrity" AFTER INSERT OR UPDATE ON "PurchaseRequest"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_request_completion();
CREATE CONSTRAINT TRIGGER "request_item_completion_integrity" AFTER UPDATE ON "PurchaseRequestItem"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_request_completion();

CREATE FUNCTION check_conversion_document() RETURNS trigger AS $$
DECLARE sale_id TEXT;
DECLARE conversion_id TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN sale_id := OLD."saleId"; ELSE sale_id := NEW."saleId"; END IF;
  SELECT "conversionId" INTO conversion_id FROM "Sale" WHERE "id" = sale_id;
  PERFORM validate_sale_conversion(conversion_id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "conversion_keeps_term" AFTER UPDATE OR DELETE ON "SaleDocument"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_conversion_document();

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_requestItemId_fkey" FOREIGN KEY ("requestItemId") REFERENCES "PurchaseRequestItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_conversionId_fkey" FOREIGN KEY ("conversionId") REFERENCES "SaleConversion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
