BEGIN;

-- Renomes preservam os snapshots já emitidos, sem UPDATE ou remoção de dados históricos.
ALTER TABLE "Sale" RENAME COLUMN "witness1Id" TO "witnessId";
ALTER TABLE "Sale" RENAME COLUMN "witness2Id" TO "legacyWitness2Id";
ALTER TABLE "Sale" RENAME CONSTRAINT "Sale_witness1Id_fkey" TO "Sale_witnessId_fkey";
ALTER TABLE "Sale" RENAME CONSTRAINT "Sale_witness2Id_fkey" TO "Sale_legacyWitness2Id_fkey";
ALTER TABLE "SaleSnapshot" RENAME COLUMN "witness1Name" TO "witnessName";
ALTER TABLE "SaleSnapshot" RENAME COLUMN "witness1Cpf" TO "witnessCpf";
ALTER TABLE "SaleSnapshot" RENAME COLUMN "witness2Name" TO "legacyWitness2Name";
ALTER TABLE "SaleSnapshot" RENAME COLUMN "witness2Cpf" TO "legacyWitness2Cpf";
ALTER TABLE "SaleSnapshot" ALTER COLUMN "legacyWitness2Name" DROP NOT NULL,
  ALTER COLUMN "legacyWitness2Cpf" DROP NOT NULL;
ALTER TABLE "Sale" ADD COLUMN "lastInstallmentValue" DECIMAL(12,2);
ALTER TABLE "SaleSnapshot" ADD COLUMN "lastInstallmentValue" DECIMAL(12,2);

ALTER TABLE "Sale" DROP CONSTRAINT "distinct_witnesses", DROP CONSTRAINT "conversion_distinct_people";
ALTER TABLE "SaleSnapshot" DROP CONSTRAINT "snapshot_distinct_witnesses";
ALTER TABLE "Sale" ADD CONSTRAINT "sale_distinct_representative_witness" CHECK (
  "status" <> 'COMPLETED' OR "representativeId" <> "witnessId"
);
ALTER TABLE "SaleSnapshot" ADD CONSTRAINT "snapshot_v2_people" CHECK (
  "version" < 2 OR ("representativeCpf" <> "witnessCpf" AND "legacyWitness2Name" IS NULL AND "legacyWitness2Cpf" IS NULL)
);

-- Regra: primeiras N-1 parcelas no valor base e última ajustada ao saldo exato.
-- A diferença entre base e última é limitada a N-1 centavos (arredondamento).
ALTER TABLE "Sale" ADD CONSTRAINT "sale_last_installment" CHECK (
  "lastInstallmentValue" IS NULL OR (
    "installmentCount" >= 1 AND "lastInstallmentValue" > 0 AND
    "installmentValue" * ("installmentCount" - 1) + "lastInstallmentValue" = "installmentBalance" AND
    abs("lastInstallmentValue" - "installmentValue") <= ("installmentCount" - 1) * 0.01
  )
);
ALTER TABLE "SaleSnapshot" ADD CONSTRAINT "snapshot_v2_installments" CHECK (
  "version" < 2 OR (
    ("installmentBalance" = 0 AND "lastInstallmentValue" IS NULL) OR
    ("installmentBalance" > 0 AND "lastInstallmentValue" IS NOT NULL AND "lastInstallmentValue" > 0 AND
     "installmentValue" * ("installmentCount" - 1) + "lastInstallmentValue" = "installmentBalance" AND
     abs("lastInstallmentValue" - "installmentValue") <= ("installmentCount" - 1) * 0.01)
  )
);

CREATE OR REPLACE FUNCTION assert_completed_sale() RETURNS trigger AS $$
DECLARE current_sale "Sale"%ROWTYPE;
BEGIN
  SELECT * INTO current_sale FROM "Sale" WHERE "id" = NEW."id";
  IF current_sale."status" = 'COMPLETED' THEN
    IF current_sale."representativeId" IS NULL OR current_sale."witnessId" IS NULL OR current_sale."representativeId" = current_sale."witnessId" THEN
      RAISE EXCEPTION 'Completed sale requires distinct representative and witness';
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

-- Conferências anteriores usam o formulário antigo: devem ser refeitas.
UPDATE "SaleConversion" SET "expiresAt" = LEAST("expiresAt", CURRENT_TIMESTAMP) WHERE "confirmedAt" IS NULL;
COMMIT;
