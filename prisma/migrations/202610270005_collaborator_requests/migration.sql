ALTER TABLE "Product" ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT false;
-- Preserva a vitrine existente apenas para cadastros ativos e válidos.
UPDATE "Product" SET "published" = true WHERE "active" AND btrim("name") <> '' AND btrim("brand") <> '' AND btrim("model") <> '' AND "price" >= 0;
ALTER TABLE "Product" ADD CONSTRAINT "published_product_valid" CHECK (NOT "published" OR (btrim("name") <> '' AND btrim("brand") <> '' AND btrim("model") <> '' AND "price" >= 0));
CREATE INDEX "Product_active_published_category_idx" ON "Product"("active", "published", "category");

ALTER TABLE "PurchaseRequest" ADD COLUMN "number" SERIAL NOT NULL;
CREATE UNIQUE INDEX "PurchaseRequest_number_key" ON "PurchaseRequest"("number");
ALTER TABLE "PurchaseRequest" ADD COLUMN "submissionKey" TEXT;
CREATE UNIQUE INDEX "PurchaseRequest_submissionKey_key" ON "PurchaseRequest"("submissionKey");

CREATE TABLE "Cart" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "collaboratorId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "checkoutToken" TEXT,
  "reviewHash" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Cart_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "Collaborator"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Cart_collaboratorId_key" ON "Cart"("collaboratorId");
CREATE UNIQUE INDEX "Cart_checkoutToken_key" ON "Cart"("checkoutToken");
CREATE TABLE "CartItem" (
  "cartId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  PRIMARY KEY ("cartId", "productId"),
  CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cart_item_positive_quantity" CHECK ("quantity" > 0 AND "quantity" <= 999)
);
CREATE INDEX "CartItem_productId_idx" ON "CartItem"("productId");
