-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "EquipmentUnit" ALTER COLUMN "serialNumber" DROP NOT NULL,
ALTER COLUMN "assetNumber" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SaleSnapshot" ALTER COLUMN "equipmentSerial" DROP NOT NULL,
ALTER COLUMN "equipmentAssetNumber" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "companyCity" TEXT NOT NULL DEFAULT 'Florianópolis',
ADD COLUMN     "companyDocument" TEXT,
ADD COLUMN     "companyName" TEXT NOT NULL DEFAULT 'Sim Digital',
ADD COLUMN     "companyState" TEXT NOT NULL DEFAULT 'SC',
ADD COLUMN     "paymentInstructions" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "PurchaseRequest" (
    "id" TEXT NOT NULL,
    "collaboratorId" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequestItem" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPriceSnapshot" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "PurchaseRequestItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PurchaseRequest_collaboratorId_createdAt_idx" ON "PurchaseRequest"("collaboratorId", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseRequest_status_createdAt_idx" ON "PurchaseRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseRequestItem_productId_idx" ON "PurchaseRequestItem"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequestItem_requestId_productId_key" ON "PurchaseRequestItem"("requestId", "productId");

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "Collaborator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestItem" ADD CONSTRAINT "PurchaseRequestItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestItem" ADD CONSTRAINT "PurchaseRequestItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Identificadores ausentes usam NULL; texto vazio ou apenas espaços não identifica uma unidade.
ALTER TABLE "EquipmentUnit" ADD CONSTRAINT "equipment_unit_identifier_required" CHECK (
  ("serialNumber" IS NOT NULL OR "assetNumber" IS NOT NULL) AND
  ("serialNumber" IS NULL OR "serialNumber" ~ '[^[:space:]]') AND
  ("assetNumber" IS NULL OR "assetNumber" ~ '[^[:space:]]')
);

-- O snapshot também preserva a ausência de um identificador, sem inventar valores.
-- A proteção append-only existente permanece ativa e não há UPDATE em snapshots antigos.
ALTER TABLE "SaleSnapshot" ADD CONSTRAINT "snapshot_identifier_required" CHECK (
  ("equipmentSerial" IS NOT NULL OR "equipmentAssetNumber" IS NOT NULL) AND
  ("equipmentSerial" IS NULL OR "equipmentSerial" ~ '[^[:space:]]') AND
  ("equipmentAssetNumber" IS NULL OR "equipmentAssetNumber" ~ '[^[:space:]]')
);

ALTER TABLE "PurchaseRequestItem" ADD CONSTRAINT "request_item_positive_quantity" CHECK ("quantity" > 0);
ALTER TABLE "PurchaseRequestItem" ADD CONSTRAINT "request_item_nonnegative_price" CHECK ("unitPriceSnapshot" >= 0);
