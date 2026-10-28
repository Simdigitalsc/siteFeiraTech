import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { SaleService } from "../src/lib/sale-service";
import { LocalDocumentStorage } from "../src/lib/document-storage";
import { PurchaseTermRenderer } from "../src/lib/term-pdf";
import { PrivateDocuments, SaleQueries } from "../src/lib/sale-queries";
import { conversionSchema } from "../src/lib/sale-validation";

test("conversão administrativa, documentos privados e rollback via Prisma/PostgreSQL isolado", { timeout: 120000 }, async (t) => {
  const pg = new PGlite();
  const root = new URL("../prisma/migrations/", import.meta.url);
  for (const entry of (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) await pg.exec(await readFile(new URL(`${entry.name}/migration.sql`, root), "utf8"));
  const port = await new Promise<number>((resolve) => { const probe = createServer(); probe.listen(0, "127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); }); });
  const socket = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1" });
  await socket.start();
  const db = new PrismaClient({ datasourceUrl: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?connection_limit=1&sslmode=disable` });
  const directory = await mkdtemp(path.join(tmpdir(), "feiratech-terms-"));
  const storage = new LocalDocumentStorage(directory); const renderer = new PurchaseTermRenderer();
  t.after(async () => { await db.$disconnect(); await socket.stop(); await pg.close(); for (const key of await readdir(directory)) await storage.remove(key); await rmdir(directory); });
  const admin = await db.admin.create({ data: { name: "TI Teste", email: "admin@example.test", passwordHash: "test-only" } });
  const authorize = async () => ({ ownerId: admin.id });
  const service = new SaleService(db, storage, renderer, authorize);
  const collaborator = await db.collaborator.create({ data: { fullName: "Comprador original", cpf: "00000000191", email: "buyer@example.test", department: "TI", phone: "48999999999", passwordHash: "test-only" } });
  const other = await db.collaborator.create({ data: { fullName: "Outra pessoa", cpf: "00000000515", email: "other@example.test", department: "TI", phone: "48999999999", passwordHash: "test-only" } });
  const people = await Promise.all(["00000000272", "00000000353"].map((cpf, i) => db.authorizedPerson.create({ data: { name: `Responsável ${i}`, cpf, role: "TI" } })));
  await db.settings.create({ data: { id: "fair", welcomeMessage: "Teste", pickupInstructions: "TI" } });
  let serial = 0;
  async function fixture(quantity = 1) {
    const product = await db.product.create({ data: { name: `Equipamento ${++serial}`, category: "CELLPHONE", brand: "Marca", model: "Modelo", price: "120.50", description: "Teste" } });
    const units = await Promise.all(Array.from({ length: quantity }, () => db.equipmentUnit.create({ data: { productId: product.id, assetNumber: `TEST-${++serial}`, accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos" } })));
    const request = await db.purchaseRequest.create({ data: { collaboratorId: collaborator.id, status: "APPROVED", items: { create: { productId: product.id, quantity, unitPriceSnapshot: "120.50" } } }, include: { items: true } });
    const input = { requestItemId: request.items[0].id, saleDate: "2026-10-27", representativeId: people[0].id, witnessId: people[1].id, units: units.map((unit) => ({ equipmentUnitId: unit.id, payment: { totalValue: "120.50", installmentBalance: "120.50", installmentCount: 2, installmentValue: "60.25", firstInstallmentDate: "2026-11-05", paymentMethod: "PAYROLL_DEDUCTION" } })) };
    return { product, units, request, input };
  }
  const first = await fixture(2);
  await t.test("validadores recusam dinheiro, datas, parcelas e responsáveis inconsistentes", () => {
    assert.equal(conversionSchema.safeParse(first.input).success, true);
    for (const patch of [{ totalValue: "-1" }, { installmentCount: 0 }, { installmentValue: "60.24" }, { firstInstallmentDate: "2026-02-30" }, { installmentBalance: "121" }, { paymentMethod: "CASH" }]) assert.equal(conversionSchema.safeParse({ ...first.input, units: first.input.units.map((unit) => ({ ...unit, payment: { ...unit.payment, ...patch } })) }).success, false);
    assert.equal(conversionSchema.safeParse({ ...first.input, witnessId: "" }).success, false);
    assert.equal(conversionSchema.safeParse({ ...first.input, representativeId: "" }).success, false);
    assert.equal(conversionSchema.safeParse({ ...first.input, representativeId: people[1].id }).success, false);
    assert.equal(conversionSchema.safeParse({ ...first.input, units: [first.input.units[0], first.input.units[0]] }).success, false);
  });
  await t.test("apenas APPROVED, unidades AVAILABLE do mesmo produto e duas pessoas ativas", async () => {
    for (const status of ["PENDING", "REJECTED", "CANCELLED"] as const) {
      await db.purchaseRequest.update({ where: { id: first.request.id }, data: { status } });
      await assert.rejects(service.prepare(first.input), /aprovadas/);
    }
    await db.purchaseRequest.update({ where: { id: first.request.id }, data: { status: "APPROVED" } });
    await assert.rejects(service.prepare({ ...first.input, units: [first.input.units[0]] }), /exatamente 2/);
    await db.equipmentUnit.update({ where: { id: first.units[0].id }, data: { status: "RESERVED" } });
    await assert.rejects(service.prepare(first.input), /disponível/);
    await db.equipmentUnit.update({ where: { id: first.units[0].id }, data: { status: "AVAILABLE" } });
    await db.authorizedPerson.update({ where: { id: people[0].id }, data: { active: false } });
    await assert.rejects(service.prepare(first.input), /ativas/);
    await db.authorizedPerson.update({ where: { id: people[0].id }, data: { active: true } });
    await db.collaborator.update({ where: { id: collaborator.id }, data: { active: false } });
    await assert.rejects(service.prepare(first.input), /inativo/);
    await db.collaborator.update({ where: { id: collaborator.id }, data: { active: true } });
    const denied = new SaleService(db, storage, renderer, async () => { throw new Error("Negado"); });
    await assert.rejects(denied.prepare(first.input), /Negado/);
    assert.equal(await db.sale.count(), 0);
  });
  const review = await service.prepare(first.input);
  await t.test("conferência não altera estoque, expira e invalida dados alterados", async () => {
    assert.equal((await service.review(review.id)).snapshots.length, 2);
    assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 2);
    assert.equal(await db.sale.count(), 0);
    const stale = await service.prepare(first.input);
    await db.product.update({ where: { id: first.product.id }, data: { name: "Nome alterado" } });
    await assert.rejects(service.confirm(stale.id), /alterados/);
    await db.product.update({ where: { id: first.product.id }, data: { name: first.product.name } });
    // updatedAt também pertence à conferência; uma nova revisão é obrigatória.
    await db.saleConversion.update({ where: { id: stale.id }, data: { expiresAt: new Date(0) } });
    await assert.rejects(service.confirm(stale.id), /expirou/);
  });
  const fresh = await service.prepare(first.input);
  const sales = await service.confirm(fresh.id);
  const documents = await db.saleDocument.findMany({ where: { saleId: { in: sales.map((s) => s.id) } } });
  await t.test("confirma todas as unidades, snapshots, PDFs e conclusão; replay não duplica", async () => {
    assert.equal(sales.length, 2); assert.notEqual(sales[0].number, sales[1].number);
    assert.equal(await db.saleSnapshot.count(), 2);
    assert.equal(await db.equipmentUnit.count({ where: { status: "SOLD" } }), 2);
    assert.ok((await db.purchaseRequest.findUniqueOrThrow({ where: { id: first.request.id } })).completedAt);
    assert.equal(documents.length, 2);
    for (const document of documents) { assert.equal(document.type, "PURCHASE_TERM"); assert.match(document.fileName, /^termo-compra-FTV-\d+\.pdf$/); assert.equal((await storage.read(document.storageKey)).subarray(0, 5).toString(), "%PDF-"); }
    assert.deepEqual(await service.confirm(fresh.id), sales);
    await assert.rejects(service.prepare(first.input), /convertido/);
    const next = await fixture(); next.input.units[0].equipmentUnitId = first.units[0].id;
    await assert.rejects(service.prepare(next.input), /disponível/);
  });
  await t.test("snapshot/histórico permanecem congelados e banco rejeita estados órfãos", async () => {
    const queries = new SaleQueries(db, authorize);
    const before = await queries.detail(sales[0].id);
    await db.collaborator.update({ where: { id: collaborator.id }, data: { fullName: "Nome novo" } });
    await db.product.update({ where: { id: first.product.id }, data: { name: "Produto novo" } });
    await db.authorizedPerson.update({ where: { id: people[0].id }, data: { name: "Representante novo" } });
    assert.deepEqual((await queries.detail(sales[0].id))!.snapshot, before!.snapshot);
    assert.equal((await queries.list({ collaborator: "Comprador original", product: first.product.name, method: "PAYROLL_DEDUCTION", date: "2026-10-27" })).count, 2);
    await assert.rejects(db.saleSnapshot.update({ where: { saleId: sales[0].id }, data: { collaboratorName: "Mudança" } }));
    await assert.rejects(db.saleSnapshot.delete({ where: { saleId: sales[0].id } }));
    await assert.rejects(db.sale.update({ where: { id: sales[0].id }, data: { totalValue: "1" } }));
    await assert.rejects(db.saleDocument.delete({ where: { id: documents[0].id } }));
    await assert.rejects(db.purchaseRequest.update({ where: { id: first.request.id }, data: { status: "CANCELLED" } }));
    await assert.rejects(db.saleConversion.update({ where: { id: fresh.id }, data: { confirmedAt: null } }));
    await assert.rejects(db.saleConversion.delete({ where: { id: fresh.id } }));
    const orphan = await fixture(); await assert.rejects(db.equipmentUnit.update({ where: { id: orphan.units[0].id }, data: { status: "SOLD" } }));
  });
  await t.test("documentos: admin/próprio dono, isolamento, inativo, anônimo e integridade", async () => {
    const reader = (role: "ADMIN" | "COLLABORATOR", ownerId: string) => new PrivateDocuments(db, storage, async () => ({ role, ownerId }));
    assert.ok(await reader("ADMIN", admin.id).read(documents[0].id));
    assert.ok(await reader("COLLABORATOR", collaborator.id).read(documents[0].id));
    assert.equal(await reader("COLLABORATOR", other.id).read(documents[0].id), null);
    assert.equal(await new PrivateDocuments(db, storage, async () => null).read(documents[0].id), null);
    await db.collaborator.update({ where: { id: collaborator.id }, data: { active: false } });
    assert.equal(await reader("COLLABORATOR", collaborator.id).read(documents[0].id), null);
    await db.collaborator.update({ where: { id: collaborator.id }, data: { active: true } });
    await assert.rejects(async () => storage.read("../../.env"), /inválida/);
    assert.throws(() => new LocalDocumentStorage("public/private"), /public/);
    if (process.platform === "win32") assert.throws(() => new LocalDocumentStorage("PUBLIC/private"), /public/);
    const corrupt = new PrivateDocuments(db, { ...storage, put: storage.put.bind(storage), remove: storage.remove.bind(storage), read: async () => Buffer.from("corrompido") }, async () => ({ role: "ADMIN", ownerId: admin.id }));
    await assert.rejects(corrupt.read(documents[0].id), /integridade/);
  });
  await t.test("falha no segundo PDF ou armazenamento desfaz todas as vendas e remove arquivos", async () => {
    for (const failure of ["pdf", "storage"]) {
      const data = await fixture(2); const count = await db.sale.count(); const files = (await readdir(directory)).sort(); let rendered = 0; let stored = 0;
      const faultyRenderer = { fingerprint: () => renderer.fingerprint(), render: async (...args: Parameters<typeof renderer.render>) => { if (failure === "pdf" && ++rendered === 2) throw new Error("PDF indisponível"); return renderer.render(...args); } };
      const faultyStorage = { read: storage.read.bind(storage), remove: storage.remove.bind(storage), put: async (bytes: Buffer) => { if (failure === "storage" && ++stored === 2) throw new Error("Disco indisponível"); return storage.put(bytes); } };
      const faulty = new SaleService(db, faultyStorage, faultyRenderer, authorize); const prepared = await faulty.prepare(data.input);
      await assert.rejects(faulty.confirm(prepared.id));
      assert.equal(await db.sale.count(), count); assert.equal(await db.saleSnapshot.count(), count);
      assert.equal(await db.equipmentUnit.count({ where: { id: { in: data.units.map((u) => u.id) }, status: "AVAILABLE" } }), 2);
      assert.equal((await db.saleConversion.findUniqueOrThrow({ where: { id: prepared.id } })).confirmedAt, null);
      assert.equal((await db.purchaseRequest.findUniqueOrThrow({ where: { id: data.request.id } })).completedAt, null);
      assert.deepEqual((await readdir(directory)).sort(), files);
    }
  });
  await t.test("confirmações concorrentes da mesma unidade permitem somente uma operação", async () => {
    const data = await fixture();
    const request = await db.purchaseRequest.create({ data: { collaboratorId: other.id, status: "APPROVED", items: { create: { productId: data.product.id, quantity: 1, unitPriceSnapshot: "120.50" } } }, include: { items: true } });
    const admin2 = await db.admin.create({ data: { name: "Outra TI", email: "admin2@example.test", passwordHash: "test-only" } });
    const service2 = new SaleService(db, storage, renderer, async () => ({ ownerId: admin2.id }));
    const a = await service.prepare(data.input); const b = await service2.prepare({ ...data.input, requestItemId: request.items[0].id });
    const results = await Promise.allSettled([service.confirm(a.id), service2.confirm(b.id)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(await db.sale.count({ where: { equipmentUnitId: data.units[0].id, status: "COMPLETED" } }), 1);
  });
  await t.test("solicitação com vários produtos conclui somente após vender todos os itens", async () => {
    const a = await fixture(); const b = await fixture();
    await db.purchaseRequestItem.update({ where: { id: b.request.items[0].id }, data: { requestId: a.request.id } });
    await service.confirm((await service.prepare(a.input)).id);
    assert.equal((await db.purchaseRequest.findUniqueOrThrow({ where: { id: a.request.id } })).completedAt, null);
    await assert.rejects(db.purchaseRequest.update({ where: { id: a.request.id }, data: { status: "REJECTED" } }));
    await service.confirm((await service.prepare(b.input)).id);
    assert.ok((await db.purchaseRequest.findUniqueOrThrow({ where: { id: a.request.id } })).completedAt);
  });
  await t.test("venda integral e parcelamentos exato/residual congelam valores e uma testemunha", async () => {
    for (const [total, balance, count, value, last, method] of [["180", "0", 0, "0", null, "PIX"], ["600", "600", 3, "200", "200.00", "PAYROLL_DEDUCTION"], ["100", "100", 3, "33.33", "33.34", "PAYROLL_DEDUCTION"]] as const) {
      const data = await fixture();
      const input = { ...data.input, units: [{ equipmentUnitId: data.units[0].id, payment: { totalValue: total, installmentBalance: balance, installmentCount: count, installmentValue: value, firstInstallmentDate: count ? "2026-11-05" : "", paymentMethod: method } }] };
      const review = await service.prepare(input);
      assert.equal((await service.review(review.id)).snapshots[0].lastInstallmentValue?.toFixed(2) ?? null, last);
      const [created] = await service.confirm(review.id);
      const sale = await db.sale.findUniqueOrThrow({ where: { id: created.id }, include: { snapshot: true, documents: true } });
      assert.equal(sale.witnessId, people[1].id); assert.equal(sale.legacyWitness2Id, null);
      assert.equal(sale.snapshot!.version, 2); assert.equal(sale.snapshot!.witnessCpf, people[1].cpf);
      assert.equal(sale.snapshot!.legacyWitness2Name, null); assert.equal(sale.snapshot!.legacyWitness2Cpf, null);
      assert.equal(sale.snapshot!.lastInstallmentValue?.toFixed(2) ?? null, last);
      assert.equal(sale.lastInstallmentValue?.toFixed(2) ?? null, last);
      assert.ok(sale.snapshot!.totalValue.equals(total)); assert.equal(sale.documents.length, 1);
      if (count) assert.ok(sale.installmentValue.times(count - 1).plus(sale.lastInstallmentValue!).equals(balance));
      assert.equal((await db.equipmentUnit.findUniqueOrThrow({ where: { id: data.units[0].id } })).status, "SOLD");
    }
  });
});
