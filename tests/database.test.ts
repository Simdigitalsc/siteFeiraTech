import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("migrations PostgreSQL e invariantes do domínio (PGlite apenas em memória nos testes)", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const root = new URL("../prisma/migrations/", import.meta.url);
  for (const dir of (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    await db.exec(await readFile(new URL(`${dir.name}/migration.sql`, root), "utf8"));
  }
  const insert = async (table: string, data: Record<string, unknown>) => {
    const keys = Object.keys(data);
    return db.query(`INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})`, Object.values(data));
  };
  const now = new Date().toISOString();
  const collaborator = { id: "c1", fullName: "Pessoa Fictícia", cpf: "00000000191", email: "pessoa@example.test", department: "TI", phone: "00000000000", passwordHash: "fixture-hash", updatedAt: now };
  await insert("Collaborator", collaborator);
  await insert("Admin", { id: "a1", name: "Admin Fictício", email: "admin@example.test", passwordHash: "fixture-hash", updatedAt: now });
  for (let i = 1; i <= 3; i++) await insert("AuthorizedPerson", { id: `w${i}`, name: `Pessoa ${i}`, cpf: `0000000000${i}`, role: "Função fictícia", updatedAt: now });
  const product = { id: "p1", name: "Monitor Fictício", category: "MONITOR", brand: "Marca", model: "Modelo", price: "120.00", description: "Teste", updatedAt: now };
  await insert("Product", product);
  for (let i = 1; i <= 2; i++) await insert("EquipmentUnit", { id: `u${i}`, productId: "p1", serialNumber: `SERIAL-${i}`, assetNumber: `ASSET-${i}`, accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos", updatedAt: now });
  const sale = { id: "s1", collaboratorId: "c1", equipmentUnitId: "u1", totalValue: "120.00", installmentBalance: "0.00", installmentCount: 0, installmentValue: "0.00", paymentMethod: "PIX", representativeId: "w1", witness1Id: "w2", witness2Id: "w3", updatedAt: now };

  await t.test("unicidade de CPF/e-mail e valores monetários não negativos", async () => {
    await assert.rejects(insert("Collaborator", { ...collaborator, id: "c2", cpf: "00000000272" }), /unique/i);
    await assert.rejects(insert("Collaborator", { ...collaborator, id: "c2", email: "outra@example.test" }), /unique/i);
    await assert.rejects(insert("Product", { ...product, id: "bad-price", price: "-1" }), /product_price_nonnegative/);
  });
  await t.test("sessão não pode misturar perfis nem apontar para dono incorreto", async () => {
    await assert.rejects(insert("Session", { id: "bad-session", tokenHash: "a".repeat(64), role: "ADMIN", collaboratorId: "c1", expiresAt: now }), /session_owner_matches_role/);
  });
  await t.test("testemunhas repetidas e parcelamento inconsistente são rejeitados", async () => {
    await assert.rejects(insert("Sale", { ...sale, id: "bad-witness", witness2Id: "w2" }), /distinct_witnesses/);
    await assert.rejects(insert("Sale", { ...sale, id: "bad-finance", installmentBalance: "121" }), /sale_financial_values/);
  });
  await t.test("venda concluída exige snapshot e unidade SOLD", async () => {
    await assert.rejects(insert("Sale", { ...sale, id: "bad-completed", status: "COMPLETED" }), /requires immutable snapshot/);
  });
  const snapshot = { id: "snap1", saleId: "s1", collaboratorName: "Pessoa Fictícia", collaboratorCpf: "00000000191", equipmentName: "Monitor Fictício", equipmentBrand: "Marca", equipmentModel: "Modelo", equipmentSerial: "SERIAL-1", equipmentAssetNumber: "ASSET-1", equipmentAccessories: "Cabo", equipmentCondition: "Bom", equipmentDefects: "Riscos", equipmentOperatingCondition: "Operante", representativeName: "Pessoa 1", representativeCpf: "00000000001", representativeRole: "Função fictícia", witness1Name: "Pessoa 2", witness1Cpf: "00000000002", witness2Name: "Pessoa 3", witness2Cpf: "00000000003", totalValue: "120.00", installmentBalance: "0", installmentCount: 0, installmentValue: "0", paymentMethod: "PIX", saleDate: now };
  await t.test("finalização atômica e estoque derivado das unidades disponíveis", async () => {
    await db.exec("BEGIN");
    try {
      await insert("Sale", { ...sale, status: "COMPLETED" });
      await insert("SaleSnapshot", snapshot);
      await db.query('UPDATE "EquipmentUnit" SET "status" = \'SOLD\' WHERE "id" = $1', ["u1"]);
      await db.exec("COMMIT");
    } catch (error) { await db.exec("ROLLBACK"); throw error; }
    const result = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM "EquipmentUnit" WHERE "productId" = $1 AND "status" = \'AVAILABLE\'', ["p1"]);
    assert.equal(result.rows[0].count, 1);
  });
  await t.test("snapshot resiste a alterações de cadastros e bloqueia update/delete", async () => {
    await db.query('UPDATE "Collaborator" SET "fullName" = $1 WHERE "id" = $2', ["Nome Alterado", "c1"]);
    await db.query('UPDATE "Product" SET "name" = $1 WHERE "id" = $2', ["Produto Alterado", "p1"]);
    const result = await db.query<{ collaboratorName: string; equipmentName: string }>('SELECT "collaboratorName", "equipmentName" FROM "SaleSnapshot" WHERE "id" = $1', ["snap1"]);
    assert.equal(result.rows[0].collaboratorName, "Pessoa Fictícia");
    assert.equal(result.rows[0].equipmentName, "Monitor Fictício");
    await assert.rejects(db.exec('UPDATE "SaleSnapshot" SET "collaboratorName" = \'Alterado\''), /immutable/);
    await assert.rejects(db.exec('DELETE FROM "SaleSnapshot"'), /immutable/);
    await assert.rejects(db.exec('UPDATE "Sale" SET "totalValue" = 100 WHERE "id" = \'s1\''), /cannot change/);
    await assert.rejects(db.exec('UPDATE "EquipmentUnit" SET "status" = \'AVAILABLE\' WHERE "id" = \'u1\''), /must remain SOLD/);
  });
  await t.test("uma unidade não pode ter duas vendas concluídas", async () => {
    await assert.rejects(insert("Sale", { ...sale, id: "s2", status: "COMPLETED" }), /one_completed_sale_per_unit/);
  });
  await t.test("uma venda suporta termo e recibo privados e documentos exigem snapshot", async () => {
    for (const [i, type] of ["PURCHASE_TERM", "DELIVERY_RECEIPT"].entries()) await insert("SaleDocument", { id: `d${i}`, saleId: "s1", type, storageKey: `private/s1/${type}.pdf`, fileName: `${type}.pdf`, sizeBytes: 100, sha256: "a".repeat(64) });
    const result = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM "SaleDocument" WHERE "saleId" = $1', ["s1"]);
    assert.equal(result.rows[0].count, 2);
    await insert("Sale", { ...sale, id: "draft", equipmentUnitId: "u2" });
    await assert.rejects(insert("SaleDocument", { id: "bad-doc", saleId: "draft", type: "PURCHASE_TERM", storageKey: "private/draft.pdf", fileName: "draft.pdf", sizeBytes: 100, sha256: "b".repeat(64) }), /requires an immutable snapshot/);
  });
});
