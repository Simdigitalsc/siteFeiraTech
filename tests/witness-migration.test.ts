import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { termFixture } from "./fixtures/term-data";

test("migration preserva testemunhas e documentos antigos sem reescrever snapshots", async (t) => {
  const db = new PGlite(); t.after(() => db.close());
  const root = new URL("../prisma/migrations/", import.meta.url);
  const name = "202610280007_single_witness_installments";
  for (const entry of (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory() && e.name < name).sort((a,b) => a.name.localeCompare(b.name))) await db.exec(await readFile(new URL(`${entry.name}/migration.sql`, root), "utf8"));
  async function insert(table: string, values: Record<string, unknown>) {
    const entries = Object.entries(values);
    await db.query(`INSERT INTO "${table}" (${entries.map(([key]) => `"${key}"`).join(",")}) VALUES (${entries.map((_, i) => `$${i + 1}`).join(",")})`, entries.map(([,v]) => v instanceof Date ? v.toISOString() : typeof v === "object" && v !== null ? v.toString() : v));
  }
  const now = new Date();
  await insert("Admin", { id: "a", name: "TI", email: "a@example.test", passwordHash: "fixture", updatedAt: now });
  await insert("Collaborator", { id: "c", fullName: "Fictício", cpf: "00000000191", email: "c@example.test", department: "TI", phone: "00000000000", passwordHash: "fixture", updatedAt: now });
  for (let i=1;i<=3;i++) await insert("AuthorizedPerson", { id: `p${i}`, name: `Fictício ${i}`, cpf: `0000000000${i}`, role: "TI", updatedAt: now });
  await insert("Product", { id: "product", name: "Teste", category: "MONITOR", brand: "Teste", model: "Teste", price: "120.50", description: "Teste", updatedAt: now });
  await insert("EquipmentUnit", { id: "u", productId: "product", assetNumber: "LEGACY", accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos", updatedAt: now });
  await insert("Sale", { id: "sale", collaboratorId: "c", equipmentUnitId: "u", representativeId: "p1", witness1Id: "p2", witness2Id: "p3", totalValue: "120.50", installmentBalance: "120.50", installmentCount: 2, installmentValue: "60.25", firstInstallmentDate: now, paymentMethod: "PIX", updatedAt: now });
  const { witnessName, witnessCpf, legacyWitness2Name: _name, legacyWitness2Cpf: _cpf, lastInstallmentValue: _last, ...legacy } = termFixture("a".repeat(64));
  void _name; void _cpf; void _last;
  await insert("SaleSnapshot", { ...legacy, version: 1, id: "snapshot", saleId: "sale", witness1Name: witnessName, witness1Cpf: witnessCpf, witness2Name: "Segunda testemunha histórica", witness2Cpf: "00000000434" });
  await insert("SaleDocument", { id: "doc", saleId: "sale", type: "PURCHASE_TERM", storageKey: "original.pdf", fileName: "original.pdf", sizeBytes: 100, sha256: "f".repeat(64) });
  await insert("PurchaseRequest", { id: "request", collaboratorId: "c", updatedAt: now });
  await insert("PurchaseRequestItem", { id: "item", requestId: "request", productId: "product", quantity: 1, unitPriceSnapshot: "120.50" });
  await insert("SaleConversion", { id: "review", requestItemId: "item", adminId: "a", input: "{}", sourceHash: "a".repeat(64), expiresAt: new Date("2100-01-01") });
  const before = (await db.query<Record<string, unknown>>('SELECT * FROM "SaleSnapshot"')).rows[0];
  const documents = (await db.query('SELECT * FROM "SaleDocument"')).rows;
  await db.exec(await readFile(new URL(`${name}/migration.sql`, root), "utf8"));
  const after = (await db.query<Record<string, unknown>>('SELECT * FROM "SaleSnapshot"')).rows[0];
  const { witnessName: newName, witnessCpf: newCpf, legacyWitness2Name, legacyWitness2Cpf, lastInstallmentValue, ...unchanged } = after;
  assert.deepEqual({ ...unchanged, witness1Name: newName, witness1Cpf: newCpf, witness2Name: legacyWitness2Name, witness2Cpf: legacyWitness2Cpf }, before);
  assert.equal(lastInstallmentValue, null);
  assert.deepEqual((await db.query('SELECT * FROM "SaleDocument"')).rows, documents);
  assert.deepEqual((await db.query('SELECT "witnessId", "legacyWitness2Id" FROM "Sale"')).rows[0], { witnessId: "p2", legacyWitness2Id: "p3" });
  assert.equal((await db.query<{ expired: boolean }>('SELECT "expiresAt" <= LOCALTIMESTAMP AS expired FROM "SaleConversion"')).rows[0].expired, true);
  await assert.rejects(db.exec('UPDATE "SaleSnapshot" SET "witnessName" = \'Outro\''), /immutable/);
  await assert.rejects(db.exec('DELETE FROM "SaleSnapshot"'), /immutable/);
  await assert.rejects(db.exec('UPDATE "Sale" SET "witnessId" = \'p1\''), /cannot change/);
});
