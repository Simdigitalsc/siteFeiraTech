import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { Prisma, type PrismaClient } from "@prisma/client";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalDocumentStorage } from "../../src/lib/document-storage";
import { PurchaseTermRenderer } from "../../src/lib/term-pdf";
import { SaleService } from "../../src/lib/sale-service";
import { OrderSaleService } from "../../src/lib/order-sale-service";
import { TermRevisionService } from "../../src/lib/term-revision-service";
import { FinanceService } from "../../src/lib/finance";
import { PrivateDocuments, SaleQueries } from "../../src/lib/sale-queries";
import type { TermRevisionInput } from "../../src/lib/term-revision-validation";
import { readOrderTerm } from "../../src/lib/order-term";

export async function checkTermRevisions(t: TestContext, db: PrismaClient) {
  const directory = await mkdtemp(path.join(tmpdir(), "ft-revisions-")), storage = new LocalDocumentStorage(directory), renderer = new PurchaseTermRenderer();
  t.after(async () => { for (const key of await readdir(directory)) await storage.remove(key); await rmdir(directory); });
  const admin = await db.admin.create({ data: { name: "Administrador da revisão", email: "revision-admin@example.test", passwordHash: "test-only" } });
  const collaborator = await db.collaborator.create({ data: { fullName: "Comprador da venda", cpf: "00000000191", email: "revision-buyer@example.test", department: "TI", phone: "48999999999", passwordHash: "test-only" } });
  const other = await db.collaborator.create({ data: { fullName: "Outro comprador", cpf: "00000000515", email: "revision-other@example.test", department: "TI", phone: "48999999999", passwordHash: "test-only" } });
  const people = await Promise.all(["00000000272", "00000000353", "00000000434"].map((cpf,index) => db.authorizedPerson.create({ data: { name: `Responsavel revisão ${index}`, role: `TI ${index}`, cpf } })));
  await db.settings.create({ data: { id: "fair", welcomeMessage: "Teste", pickupInstructions: "TI" } });
  const authorize = async () => ({ ownerId: admin.id }), service = new TermRevisionService(db, storage, renderer, authorize), finance = new FinanceService(db, authorize), queries = new SaleQueries(db, authorize);
  let sequence = 0;
  async function fixture(order = false) {
    const prices = order ? ["70", "64", "400"] : ["120"];
    const products = await Promise.all(prices.map(price => db.product.create({ data: { name: `Produto revisão ${++sequence}`, category: "MONITOR", brand: "Marca", model: "Modelo", price, description: "Teste" } })));
    const units = await Promise.all(products.map(product => db.equipmentUnit.create({ data: { productId: product.id, assetNumber: `REV-${++sequence}`, accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos" } })));
    const request = await db.purchaseRequest.create({ data: { collaboratorId: collaborator.id, status: "APPROVED", items: { create: products.map((product,index) => ({ productId: product.id, quantity: 1, unitPriceSnapshot: prices[index] })) } }, include: { items: true } });
    const common = { saleDate: "2026-11-12", representativeId: people[0].id, witnessId: people[1].id };
    let sales;
    if (order) {
      const converter = new OrderSaleService(db, storage, renderer, authorize);
      const prepared = await converter.prepare({ ...common, requestId: request.id, installmentCount: 3, firstInstallmentDate: "2026-12-07", paymentMethod: "PAYROLL_DEDUCTION", units: units.map((unit,index) => ({ requestItemId: request.items.find(item => item.productId === unit.productId)!.id, equipmentUnitId: unit.id, totalValue: prices[index] })) });
      sales = await converter.confirm(prepared.id);
    } else {
      const converter = new SaleService(db, storage, renderer, authorize);
      const prepared = await converter.prepare({ ...common, requestItemId: request.items[0].id, units: [{ equipmentUnitId: units[0].id, payment: { totalValue: "120", installmentBalance: "120", installmentCount: 2, installmentValue: "60", firstInstallmentDate: "2026-12-07", paymentMethod: "PAYROLL_DEDUCTION" } }] });
      sales = await converter.confirm(prepared.id);
    }
    return { sales, units, request, products };
  }
  async function inputFor(saleId: string): Promise<TermRevisionInput> {
    const options = await service.options(saleId);
    return { saleId, operationId: options.operationId, baseRevisionId: options.baseRevisionId, representativeId: people[2].id, witnessId: people[1].id, reason: "Correção de responsáveis para emissão do termo", payment: options.payment };
  }
  const first = await fixture(), saleId = first.sales[0].id;
  const original = await db.sale.findUniqueOrThrow({ where: { id: saleId }, include: { snapshot: true, financialPlan: true, installments: true, documents: true } });
  const originalBytes = await storage.read(original.documents[0].storageKey);
  await t.test("admin revisa representante e testemunha, mantendo venda, snapshot, estoque e pagamento", async () => {
    const input = await inputFor(saleId); const result = await service.revise(input);
    assert.equal(result.number, 2); assert.deepEqual(await service.revise(input), result);
    const current = await queries.detail(saleId); assert.ok(current?.currentRevision);
    const term = readOrderTerm(current.currentRevision.snapshot);
    assert.equal(term.header.representativeName, people[2].name); assert.equal(term.header.representativeRole, people[2].role); assert.equal(term.header.witnessName, people[1].name);
    const frozen = await db.sale.findUniqueOrThrow({ where: { id: saleId }, include: { snapshot: true, financialPlan: true, installments: true } });
    assert.deepEqual(frozen.snapshot, original.snapshot); assert.deepEqual(frozen.installments, original.installments); assert.deepEqual(frozen.financialPlan, original.financialPlan);
    assert.equal(frozen.totalValue.toFixed(2), "120.00"); assert.equal(frozen.representativeId, people[0].id);
    assert.equal((await db.equipmentUnit.findUniqueOrThrow({ where: { id: first.units[0].id } })).status, "SOLD");
    assert.equal(await db.sale.count(), 1); assert.equal(await db.salePaymentRevision.count(), 0); assert.equal(current.documents.length, 2);
    assert.deepEqual(await storage.read(original.documents[0].storageKey), originalBytes);
    assert.equal(current.revisions[0].actorName, admin.name); assert.equal(current.revisions[0].paymentChanged, false);
  });
  await t.test("valida autorização, pessoas ativas distintas, motivo, total fixo e mass assignment", async () => {
    const denied = new TermRevisionService(db, storage, renderer, async () => { throw new Error("Negado"); });
    await assert.rejects(denied.options(saleId), /Negado/); await assert.rejects(denied.revise({}), /Negado/);
    const input = await inputFor(saleId);
    await assert.rejects(service.revise({ ...input, witnessId: input.representativeId }), /diferentes/);
    await assert.rejects(service.revise({ ...input, reason: "" }));
    await assert.rejects(service.revise({ ...input, payment: { ...input.payment, totalValue: "121" } }), /total/);
    await assert.rejects(service.revise({ ...input, collaboratorId: other.id }));
    await db.authorizedPerson.update({ where: { id: people[2].id }, data: { active: false } });
    await assert.rejects(service.revise(input), /ativos/);
    await db.authorizedPerson.update({ where: { id: people[2].id }, data: { active: true } });
  });
  await t.test("parcelas, forma e primeira data são revisadas sem duplicar o financeiro", async () => {
    const input = await inputFor(saleId);
    await service.revise({ ...input, payment: { ...input.payment!, installmentCount: 3, installmentValue: "40", firstInstallmentDate: "2027-01-31", paymentMethod: "BOLETO" } });
    const rows = await finance.receipts(saleId);
    assert.equal(rows.length, 3); assert.deepEqual(rows.map(row => row.amount.toFixed(2)), ["40.00", "40.00", "40.00"]);
    assert.deepEqual(rows.map(row => row.dueDate.toISOString().slice(0,10)), ["2027-01-31", "2027-02-28", "2027-03-31"]);
    const report = await finance.report({}); assert.equal(report.totals.sold, "120.00"); assert.equal(report.totals.pending, "120.00"); assert.equal(report.rows[0].method, "BOLETO");
    assert.equal((await finance.report({ method: "BOLETO" })).totals.sold, "120.00"); assert.equal((await finance.report({ method: "PAYROLL_DEDUCTION" })).rows.length, 0);
    const old = await finance.receiptHistory(saleId); assert.deepEqual(old.map(row => row.id).sort(), original.installments.map(row => row.id).sort());
    const oldPayment = old[0];
    await assert.rejects(finance.changeReceipt({ id: oldPayment.id, version: oldPayment.updatedAt.toISOString(), action: "PAY", confirmed: true, reason: "" }), /substituído/);
    await assert.rejects(db.$transaction(async tx => { await tx.$queryRaw`SELECT set_config('app.receipt_admin',${admin.id},true)`; await tx.paymentInstallment.update({ where: { id: oldPayment.id }, data: { status: "PAID", paidAt: new Date() } }); }), /Superseded/);
  });
  await t.test("parcelas recebidas bloqueiam alteração financeira, mas permitem corrigir responsáveis", async () => {
    const row = (await finance.receipts(saleId))[0];
    await finance.changeReceipt({ id: row.id, version: row.updatedAt.toISOString(), action: "PAY", confirmed: true, reason: "" });
    assert.equal((await service.options(saleId)).paymentLocked, true);
    const input = await inputFor(saleId);
    await assert.rejects(service.revise({ ...input, payment: { ...input.payment!, paymentMethod: "PIX" } }), /recebidas/);
    await service.revise({ ...input, payment: null, representativeId: people[0].id });
    assert.equal((await finance.receipts(saleId)).filter(row => row.status === "PAID").length, 1);
    assert.equal((await finance.report({})).totals.received, "40.00");
  });
  await t.test("reversão auditada permite novo cronograma; histórico de recebimentos permanece", async () => {
    const row = (await finance.receipts(saleId)).find(row => row.status === "PAID")!;
    await finance.changeReceipt({ id: row.id, version: row.updatedAt.toISOString(), action: "REVERSE", confirmed: true, reason: "Recebimento de demonstração registrado indevidamente" });
    const input = await inputFor(saleId);
    await service.revise({ ...input, payment: { ...input.payment!, installmentCount: 2, installmentValue: "60", paymentMethod: "PIX" } });
    assert.equal((await finance.receipts(saleId)).length, 2);
    assert.equal((await finance.receiptHistory(saleId)).flatMap(row => row.events).length, 2);
    const report = await finance.report({}); assert.equal(report.totals.received, "0.00"); assert.equal(report.totals.pending, "120.00");
  });
  await t.test("versão obsoleta é recusada e documento revisado continua privado", async () => {
    const stale = await inputFor(saleId); await service.revise(await inputFor(saleId));
    await assert.rejects(service.revise(stale), /outro administrador/);
    const doc = await db.saleDocument.findFirstOrThrow({ where: { termRevisionId: { not: null } }, orderBy: { createdAt: "desc" } });
    for (const actor of [{ role: "ADMIN" as const, ownerId: admin.id }, { role: "COLLABORATOR" as const, ownerId: collaborator.id }]) assert.ok(await new PrivateDocuments(db, storage, async () => actor).read(doc.id));
    for (const actor of [null, { role: "COLLABORATOR" as const, ownerId: other.id }]) assert.equal(await new PrivateDocuments(db, storage, async () => actor).read(doc.id), null);
    await assert.rejects(db.termRevision.update({ where: { id: doc.termRevisionId! }, data: { reason: "Alterada" } }), /immutable/);
    await assert.rejects(db.saleDocument.delete({ where: { id: doc.id } }), /immutable/);
    const plan = await db.salePaymentRevision.findFirstOrThrow(); await assert.rejects(db.salePaymentRevision.update({ where: { id: plan.id }, data: { schedule: [] } }), /immutable/);
    assert.deepEqual(await storage.read(original.documents[0].storageKey), originalBytes);
  });
  await t.test("falha no PDF ou storage desfaz revisão e cronograma inteiros", async () => {
    for (const failure of ["pdf", "storage"]) {
      const input = await inputFor(saleId), terms = await db.termRevision.count(), plans = await db.salePaymentRevision.count(), rows = await db.paymentInstallment.count(), docs = await db.saleDocument.count();
      const broken = new TermRevisionService(db, failure === "storage" ? { put: async () => { throw new Error("storage simulado"); }, read: key => storage.read(key), remove: key => storage.remove(key) } : storage, failure === "pdf" ? { fingerprint: () => renderer.fingerprint(), render: async () => { throw new Error("pdf simulado"); } } : renderer, authorize);
      await assert.rejects(broken.revise({ ...input, payment: { ...input.payment!, paymentMethod: "OTHER" } }), /simulado/);
      assert.equal(await db.termRevision.count(), terms); assert.equal(await db.salePaymentRevision.count(), plans); assert.equal(await db.paymentInstallment.count(), rows); assert.equal(await db.saleDocument.count(), docs);
    }
  });
  const grouped = await fixture(true);
  await t.test("termo do pedido inteiro é revisado em conjunto a partir de qualquer equipamento", async () => {
    const snapshots = await db.saleSnapshot.findMany({ where: { saleId: { in: grouped.sales.map(sale => sale.id) } }, orderBy: { saleId: "asc" } });
    const input = await inputFor(grouped.sales[1].id);
    const result = await service.revise({ ...input, payment: { ...input.payment!, installmentCount: 7, installmentValue: "76.28", firstInstallmentDate: "2027-01-30", paymentMethod: "BOLETO" } });
    for (const sale of grouped.sales) { const detail = await queries.detail(sale.id); assert.equal(detail?.currentRevision?.id, result.revisionId); assert.equal(detail.documents.length, 2); }
    assert.deepEqual(await db.saleSnapshot.findMany({ where: { saleId: { in: grouped.sales.map(sale => sale.id) } }, orderBy: { saleId: "asc" } }), snapshots);
    const rows = (await Promise.all(grouped.sales.map(sale => finance.receipts(sale.id)))).flat();
    for (let n = 1; n <= 7; n++) assert.equal(rows.filter(row => row.installmentNumber === n).reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0)).toFixed(2), n === 7 ? "76.32" : "76.28");
    assert.equal((await finance.report({ method: "BOLETO" })).totals.sold, "534.00");
  });
  await t.test("integral limpa parcelas e saldo, mantendo totais e cronograma vigente", async () => {
    const input = await inputFor(saleId);
    await service.revise({ ...input, payment: { ...input.payment!, installmentBalance: "0", installmentCount: 0, installmentValue: "0", firstInstallmentDate: "", paymentMethod: "PIX" } });
    const current = await queries.detail(saleId), term = readOrderTerm(current!.currentRevision!.snapshot);
    assert.equal(term.header.installmentCount, 0); assert.equal(term.header.firstInstallmentDate, null);
    const rows = await finance.receipts(saleId); assert.equal(rows.length, 1); assert.equal(rows[0].amount.toFixed(2), "120.00");
    assert.equal((await finance.report({})).totals.sold, "654.00");
  });
  await t.test("admin inativo e sessão expirada não conseguem salvar revisão", async () => {
    const input = await inputFor(saleId);
    const session = await db.session.create({ data: { role: "ADMIN", adminId: admin.id, tokenHash: "a".repeat(64), expiresAt: new Date(0) } });
    await assert.rejects(new TermRevisionService(db, storage, renderer, async () => ({ ownerId: admin.id, id: session.id })).revise(input), /sessão expirou/);
    await db.admin.update({ where: { id: admin.id }, data: { active: false } });
    await assert.rejects(service.revise(input), /inativo/);
    await db.admin.update({ where: { id: admin.id }, data: { active: true } });
  });
  return { service, fixture, inputFor, renderer, storage, directory, admin, collaborator, other, people, first, grouped, finance, queries };
}
