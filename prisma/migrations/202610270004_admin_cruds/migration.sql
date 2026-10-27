-- Renomeia o valor sem excluir/recriar produtos ou perder dados existentes.
ALTER TYPE "Category" RENAME VALUE 'PHONE' TO 'CELLPHONE';
ALTER TABLE "ProductImage" ADD COLUMN "storageKey" TEXT;
CREATE UNIQUE INDEX "ProductImage_storageKey_key" ON "ProductImage"("storageKey");
