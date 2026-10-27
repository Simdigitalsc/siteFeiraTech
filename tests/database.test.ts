import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { companyDefaults } from "../src/lib/settings-defaults";

test("nova migration preserva dados existentes e as proteções anteriores", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const root = new URL("../prisma/migrations/", import.meta.url);
  for (const name of ["202610270001_initial", "202610270002_integrity"]) {
    await db.exec(await readFile(new URL(`${name}/migration.sql`, root), "utf8"));
  }
  await db.exec(`
    INSERT INTO "Product" ("id", "name", "category", "brand", "model", "price", "description", "updatedAt")
    VALUES ('legacy-product', 'Produto existente', 'MONITOR', 'Marca', 'Modelo', 123.45, 'Descrição', NOW());
    INSERT INTO "EquipmentUnit" ("id", "productId", "serialNumber", "assetNumber", "accessories", "condition", "operatingCondition", "knownDefects", "updatedAt")
    VALUES ('legacy-unit', 'legacy-product', 'LEGACY-SERIAL', 'LEGACY-ASSET', 'Cabo', 'Bom', 'Operante', 'Riscos', NOW());
    INSERT INTO "Settings" ("id", "welcomeMessage", "pickupInstructions", "active", "updatedAt")
    VALUES ('fair', 'Mensagem existente', 'Instrução existente', false, NOW());
  `);
  const before = (await db.query('SELECT * FROM "EquipmentUnit"')).rows;
  await db.exec(await readFile(new URL("202610270003_requests_settings_identifiers/migration.sql", root), "utf8"));
  assert.deepEqual((await db.query('SELECT * FROM "EquipmentUnit"')).rows, before);
  const settings = (await db.query('SELECT "welcomeMessage", "pickupInstructions", "active", "companyName", "companyCity", "companyState", "companyDocument", "paymentInstructions" FROM "Settings"')).rows[0];
  assert.deepEqual(settings, { ...companyDefaults, welcomeMessage: "Mensagem existente", pickupInstructions: "Instrução existente", active: false, companyDocument: null, paymentInstructions: "" });
  const triggers = (await db.query<{ tgname: string }>('SELECT tgname FROM pg_trigger WHERE NOT tgisinternal')).rows.map((row) => row.tgname);
  for (const trigger of ["immutable_sale_snapshot", "protect_frozen_sale", "completed_sale_integrity", "sold_unit_integrity", "document_requires_snapshot"]) assert.ok(triggers.includes(trigger), trigger);
  await db.exec(`INSERT INTO "Product" ("id", "name", "category", "brand", "model", "price", "description", "updatedAt") VALUES ('legacy-phone', 'Celular existente', 'PHONE', 'Marca', 'Modelo', 100, 'Descrição', NOW());
    INSERT INTO "ProductImage" ("id", "productId", "url", "alt") VALUES ('legacy-image', 'legacy-phone', '/images/equipment.svg', 'Foto antiga');`);
  await db.exec(await readFile(new URL("202610270004_admin_cruds/migration.sql", root), "utf8"));
  assert.equal((await db.query<{ category: string }>('SELECT "category" FROM "Product" WHERE "id" = $1', ["legacy-phone"])).rows[0].category, "CELLPHONE");
  assert.deepEqual((await db.query('SELECT "url", "storageKey" FROM "ProductImage" WHERE "id" = $1', ["legacy-image"])).rows[0], { url: "/images/equipment.svg", storageKey: null });
  await db.exec(`INSERT INTO "Collaborator" ("id", "fullName", "cpf", "email", "department", "phone", "passwordHash", "updatedAt") VALUES ('legacy-collaborator', 'Pessoa Exemplo', '00000000191', 'legacy@example.test', 'TI', '00000000000', 'fixture', NOW());
    INSERT INTO "PurchaseRequest" ("id", "collaboratorId", "updatedAt") VALUES ('legacy-request', 'legacy-collaborator', NOW());`);
  await db.exec(await readFile(new URL("202610270005_collaborator_requests/migration.sql", root), "utf8"));
  assert.equal((await db.query<{ published: boolean }>('SELECT "published" FROM "Product" WHERE "id" = $1', ["legacy-phone"])).rows[0].published, true);
  const legacyRequest = (await db.query<{ number: number; collaboratorId: string }>('SELECT "number", "collaboratorId" FROM "PurchaseRequest" WHERE "id" = $1', ["legacy-request"])).rows[0];
  assert.ok(legacyRequest.number > 0); assert.equal(legacyRequest.collaboratorId, "legacy-collaborator");
});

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

  await t.test("unidades aceitam um identificador, múltiplos NULLs, e mantêm a unicidade dos preenchidos", async () => {
    await insert("Product", { ...product, id: "p-identifiers" });
    const unit = { productId: "p-identifiers", accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos", updatedAt: now };
    await insert("EquipmentUnit", { ...unit, id: "serial-only", serialNumber: "ONLY-SERIAL-1", assetNumber: null });
    await insert("EquipmentUnit", { ...unit, id: "serial-only-2", serialNumber: "ONLY-SERIAL-2", assetNumber: null });
    await insert("EquipmentUnit", { ...unit, id: "asset-only", serialNumber: null, assetNumber: "ONLY-ASSET-1" });
    await insert("EquipmentUnit", { ...unit, id: "asset-only-2", serialNumber: null, assetNumber: "ONLY-ASSET-2" });
    for (const identifiers of [{}, { serialNumber: null, assetNumber: null }, { serialNumber: "", assetNumber: "  " }, { serialNumber: "\t\n", assetNumber: null }]) {
      await assert.rejects(insert("EquipmentUnit", { ...unit, id: "no-identifier", ...identifiers }), /equipment_unit_identifier_required/);
    }
    await assert.rejects(insert("EquipmentUnit", { ...unit, id: "duplicate-serial", serialNumber: "ONLY-SERIAL-1" }), /unique/i);
    await assert.rejects(insert("EquipmentUnit", { ...unit, id: "duplicate-asset", assetNumber: "ONLY-ASSET-1" }), /unique/i);
    await assert.rejects(db.query('UPDATE "EquipmentUnit" SET "serialNumber" = NULL WHERE "id" = $1', ["serial-only"]), /equipment_unit_identifier_required/);
  });
  await t.test("solicitação referencia produtos, preserva preço capturado e não reserva nem baixa estoque", async () => {
    const before = await db.query('SELECT "id", "status" FROM "EquipmentUnit" ORDER BY "id"');
    await insert("PurchaseRequest", { id: "r1", collaboratorId: "c1", updatedAt: now });
    await insert("PurchaseRequestItem", { id: "ri1", requestId: "r1", productId: "p1", quantity: 2, unitPriceSnapshot: "120.00" });
    await insert("Product", { ...product, id: "p-request" });
    await insert("PurchaseRequestItem", { id: "ri2", requestId: "r1", productId: "p-request", quantity: 1, unitPriceSnapshot: "0.00" });
    assert.equal((await db.query<{ status: string }>('SELECT "status" FROM "PurchaseRequest" WHERE "id" = $1', ["r1"])).rows[0].status, "PENDING");
    await db.query('UPDATE "Product" SET "price" = 999 WHERE "id" = $1', ["p1"]);
    assert.equal((await db.query<{ price: string }>('SELECT "unitPriceSnapshot"::text AS price FROM "PurchaseRequestItem" WHERE "id" = $1', ["ri1"])).rows[0].price, "120.00");
    for (const status of ["APPROVED", "REJECTED", "CANCELLED"]) await db.query('UPDATE "PurchaseRequest" SET "status" = $1 WHERE "id" = $2', [status, "r1"]);
    assert.deepEqual((await db.query('SELECT "id", "status" FROM "EquipmentUnit" ORDER BY "id"')).rows, before.rows);
    assert.equal((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM "Sale"')).rows[0].count, 0);
    await db.query('UPDATE "Product" SET "price" = 120 WHERE "id" = $1', ["p1"]);
    await assert.rejects(insert("PurchaseRequestItem", { id: "duplicate-item", requestId: "r1", productId: "p1", quantity: 1, unitPriceSnapshot: "120" }), /unique/i);
    for (const quantity of [0, -1]) await assert.rejects(insert("PurchaseRequestItem", { id: "bad-quantity", requestId: "r1", productId: "p1", quantity, unitPriceSnapshot: "120" }), /request_item_positive_quantity/);
    await assert.rejects(insert("PurchaseRequestItem", { id: "bad-price-item", requestId: "r1", productId: "p1", quantity: 1, unitPriceSnapshot: "-0.01" }), /request_item_nonnegative_price/);
    await assert.rejects(insert("PurchaseRequest", { id: "bad-owner", collaboratorId: "missing", updatedAt: now }), /foreign key/i);
    await assert.rejects(insert("PurchaseRequestItem", { id: "bad-product", requestId: "r1", productId: "missing", quantity: 1, unitPriceSnapshot: "120" }), /foreign key/i);
    await assert.rejects(insert("PurchaseRequestItem", { id: "bad-request", requestId: "missing", productId: "p1", quantity: 1, unitPriceSnapshot: "120" }), /foreign key/i);
    await assert.rejects(db.query('DELETE FROM "Product" WHERE "id" = $1', ["p-request"]), /foreign key/i);
  });
  await t.test("Settings tem defaults centralizados, documento opcional e instruções independentes", async () => {
    await insert("Settings", { id: "fair", welcomeMessage: "Bem-vindo", pickupInstructions: "Retirar com TI", updatedAt: now });
    const result = await db.query<{ companyName: string; companyCity: string; companyState: string; companyDocument: string | null; paymentInstructions: string }>('SELECT "companyName", "companyCity", "companyState", "companyDocument", "paymentInstructions" FROM "Settings" WHERE "id" = $1', ["fair"]);
    assert.deepEqual(result.rows[0], { ...companyDefaults, companyDocument: null, paymentInstructions: "" });
    await db.query('UPDATE "Settings" SET "companyName" = $1, "companyCity" = $2, "companyState" = $3, "companyDocument" = $4, "paymentInstructions" = $5 WHERE "id" = $6', ["Empresa Teste", "Outra Cidade", "PR", "DOCUMENTO-FICTICIO", "Pagamento confirmado pela TI", "fair"]);
    const settings = (await db.query<{ pickupInstructions: string; paymentInstructions: string }>('SELECT "pickupInstructions", "paymentInstructions" FROM "Settings" WHERE "id" = $1', ["fair"])).rows[0];
    assert.equal(settings.pickupInstructions, "Retirar com TI");
    assert.equal(settings.paymentInstructions, "Pagamento confirmado pela TI");
  });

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
  await t.test("snapshots preservam identificador ausente e continuam exigindo ao menos um", async () => {
    for (const [id, serial, asset] of [["serial-snapshot", "SERIAL-2", null], ["asset-snapshot", null, "ASSET-2"]]) {
      await insert("Sale", { ...sale, id: `sale-${id}`, equipmentUnitId: "u2" });
      await insert("SaleSnapshot", { ...snapshot, id, saleId: `sale-${id}`, equipmentSerial: serial, equipmentAssetNumber: asset });
      await assert.rejects(db.query('UPDATE "SaleSnapshot" SET "equipmentSerial" = $1 WHERE "id" = $2', ["alterado", id]), /immutable/);
    }
    await insert("Sale", { ...sale, id: "sale-no-identifier", equipmentUnitId: "u2" });
    await assert.rejects(insert("SaleSnapshot", { ...snapshot, id: "no-identifier", saleId: "sale-no-identifier", equipmentSerial: null, equipmentAssetNumber: null }), /snapshot_identifier_required/);
  });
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
