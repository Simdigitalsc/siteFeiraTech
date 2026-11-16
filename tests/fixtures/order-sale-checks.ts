import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import type { PrismaClient } from "@prisma/client";
import { OrderSaleService } from "../../src/lib/order-sale-service";
import { LocalDocumentStorage } from "../../src/lib/document-storage";
import { PurchaseTermRenderer } from "../../src/lib/term-pdf";
import { PrivateDocuments, SaleQueries } from "../../src/lib/sale-queries";
import { FinanceService } from "../../src/lib/finance";
import { readOrderTerm } from "../../src/lib/order-term";
import { moneyCents } from "../../src/lib/installments";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export async function checkOrderSales(t: TestContext, db: PrismaClient) {
  const directory = await mkdtemp(path.join(tmpdir(), "ft-order-")), storage = new LocalDocumentStorage(directory), renderer = new PurchaseTermRenderer();
  t.after(async () => { for (const key of await readdir(directory)) await storage.remove(key); await rmdir(directory); });
  const admin = await db.admin.create({ data: { name: "Admin teste", email: "order-admin@example.test", passwordHash: "test-only" } });
  const collaborator = await db.collaborator.create({ data: { fullName: "Comprador do pedido", cpf: "00000000191", email: "order-buyer@example.test", department: "TI", phone: "48999999999", passwordHash: "test-only" } });
  const other = await db.collaborator.create({ data: { fullName: "Outro comprador", cpf: "00000000515", email: "order-other@example.test", department: "TI", phone: "48999999999", passwordHash: "test-only" } });
  const people = await Promise.all(["00000000272", "00000000353"].map((cpf, index) => db.authorizedPerson.create({ data: { name: `Responsavel ${index}`, cpf, role: "TI" } })));
  await db.settings.create({ data: { id: "fair", welcomeMessage: "Teste", pickupInstructions: "TI" } });
  const authorize = async () => ({ ownerId: admin.id }), service = new OrderSaleService(db, storage, renderer, authorize);
  let sequence = 0;
  async function fixture(values = ["70.00", "64.00", "400.00"], count = 3) {
    const products = await Promise.all(values.map(price => db.product.create({ data: { name: `Produto ${++sequence}`, brand: "Marca", model: "Modelo", category: "MONITOR", price, description: "Teste" } })));
    const units = await Promise.all(products.map(product => db.equipmentUnit.create({ data: { productId: product.id, assetNumber: `ORDER-${++sequence}`, accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos" } })));
    const request = await db.purchaseRequest.create({ data: { collaboratorId: collaborator.id, status: "APPROVED", items: { create: products.map((product, index) => ({ productId: product.id, quantity: 1, unitPriceSnapshot: values[index] })) } }, include: { items: true } });
    const input = { requestId: request.id, saleDate: "2026-11-16", representativeId: people[0].id, witnessId: people[1].id, installmentCount: count, firstInstallmentDate: count ? "2026-12-10" : "", paymentMethod: "PAYROLL_DEDUCTION", units: units.map((unit, index) => ({ requestItemId: request.items.find(item => item.productId === unit.productId)!.id, equipmentUnitId: unit.id, totalValue: values[index] })) };
    return { request, units, input };
  }
  const first = await fixture();
  await t.test("exige pedido aprovado completo, unidades corretas e autorização", async () => {
    await assert.rejects(service.prepare({ ...first.input, units: first.input.units.slice(0, 1) }), /todos/);
    const swapped = first.input.units.map(unit => ({ ...unit })); swapped[0].equipmentUnitId = first.units[1].id; swapped[1].equipmentUnitId = first.units[0].id;
    await assert.rejects(service.prepare({ ...first.input, units: swapped }), /produto solicitado/);
    await db.purchaseRequest.update({ where: { id: first.request.id }, data: { status: "PENDING" } });
    await assert.rejects(service.prepare(first.input), /aprovada/);
    await db.purchaseRequest.update({ where: { id: first.request.id }, data: { status: "APPROVED" } });
    const denied = new OrderSaleService(db, storage, renderer, async () => { throw new Error("Negado"); });
    await assert.rejects(denied.prepare(first.input), /Negado/);
  });
  const prepared = await service.prepare(first.input);
  await t.test("conferência tem total e parcelas globais e não baixa estoque", async () => {
    const review = await service.review(prepared.id);
    assert.equal(review.term.items.length, 3); assert.equal(review.term.payment.total, "534.00"); assert.equal(review.term.payment.value, "178.00");
    assert.equal(await db.sale.count(), 0); assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 3);
  });
  let sales: { id: string; number: number }[] = [];
  await t.test("pedido completo cria vendas e snapshots individuais, um único PDF e replay idempotente", async () => {
    sales = await service.confirm(prepared.id); assert.equal(sales.length, 3);
    assert.equal(await db.saleSnapshot.count(), 3); assert.equal(await db.saleDocument.count(), 1);
    assert.equal(await db.equipmentUnit.count({ where: { status: "SOLD" } }), 3);
    assert.ok((await db.purchaseRequest.findUniqueOrThrow({ where: { id: first.request.id } })).completedAt);
    assert.deepEqual(await service.confirm(prepared.id), sales);
    const query = new SaleQueries(db, authorize);
    for (const sale of sales) assert.equal((await query.detail(sale.id))!.documents.length, 1);
  });
  const document = await db.saleDocument.findFirstOrThrow();
  await t.test("termo compartilhado continua privado, íntegro e restrito ao comprador e admin", async () => {
    for (const actor of [{ role: "ADMIN" as const, ownerId: admin.id }, { role: "COLLABORATOR" as const, ownerId: collaborator.id }]) assert.ok(await new PrivateDocuments(db, storage, async () => actor).read(document.id));
    assert.equal(await new PrivateDocuments(db, storage, async () => null).read(document.id), null);
    assert.equal(await new PrivateDocuments(db, storage, async () => ({ role: "COLLABORATOR", ownerId: other.id })).read(document.id), null);
    const frozen = readOrderTerm((await db.saleOrder.findUniqueOrThrow({ where: { id: prepared.id } })).snapshot!);
    assert.equal(frozen.items.length, 3); assert.equal(frozen.header.totalValue.toFixed(2), "534.00");
  });
  await t.test("snapshot do pedido, snapshots antigos e documento são imutáveis", async () => {
    await assert.rejects(db.saleOrder.update({ where: { id: prepared.id }, data: { snapshot: {} } }), /immutable/);
    await assert.rejects(db.saleSnapshot.updateMany({ where: { saleId: sales[0].id }, data: { equipmentName: "Alterado" } }), /immutable/);
    await assert.rejects(db.saleDocument.delete({ where: { id: document.id } }), /immutable/);
    await assert.rejects(service.prepare(first.input), /possui vendas/);
  });
  await t.test("cronograma financeiro fecha cada parcela global e não duplica receita", async () => {
    const rows = await db.paymentInstallment.findMany({ where: { saleId: { in: sales.map(sale => sale.id) } } });
    for (let n = 1; n <= 3; n++) assert.equal(rows.filter(row => row.installmentNumber === n).reduce((sum, row) => sum + moneyCents(row.amount.toFixed(2))!, BigInt(0)), BigInt(17800));
    const report = await new FinanceService(db, authorize).report({});
    assert.equal(report.totals.sold, "534.00"); assert.equal(report.totals.pending, "534.00"); assert.equal(report.totals.equipment, 3);
  });
  await t.test("arredondamento, centavos e unidades com rateio zero permanecem consistentes", async () => {
    const f = await fixture(["0.01", "0.01", "0.01"], 3), p = await service.prepare(f.input);
    await service.confirm(p.id);
    const rows = await db.paymentInstallment.findMany({ where: { sale: { orderId: p.id } } });
    for (let n = 1; n <= 3; n++) assert.equal(rows.filter(row => row.installmentNumber === n).reduce((sum, row) => sum + moneyCents(row.amount.toFixed(2))!, BigInt(0)), BigInt(1));
  });
  await t.test("pagamento integral gera termo sem parcelamento e cronograma por unidade", async () => {
    const f = await fixture(["100", "0"], 0), p = await service.prepare(f.input);
    await service.confirm(p.id);
    const order = await db.saleOrder.findUniqueOrThrow({ where: { id: p.id } }), term = readOrderTerm(order.snapshot!);
    assert.equal(term.header.installmentCount, 0); assert.equal(term.header.firstInstallmentDate, null);
    assert.equal(await db.paymentInstallment.count({ where: { sale: { orderId: p.id } } }), 2);
  });
  await t.test("falha no PDF reverte o pedido inteiro, sem snapshots ou documentos órfãos", async () => {
    const f = await fixture(), before = await db.sale.count();
    const broken = new OrderSaleService(db, storage, { fingerprint: () => renderer.fingerprint(), render: async () => { throw new Error("Falha PDF simulada"); } }, authorize);
    const p = await broken.prepare(f.input); await assert.rejects(broken.confirm(p.id), /Falha PDF/);
    assert.equal(await db.sale.count(), before); assert.equal(await db.sale.count({ where: { orderId: p.id } }), 0);
    assert.equal(await db.equipmentUnit.count({ where: { id: { in: f.units.map(unit => unit.id) }, status: "AVAILABLE" } }), 3);
  });
  await t.test("alteração entre conferência e confirmação exige nova revisão", async () => {
    const f = await fixture(), p = await service.prepare(f.input);
    await db.equipmentUnit.update({ where: { id: f.units[0].id }, data: { condition: "Alterada" } });
    await assert.rejects(service.confirm(p.id), /alterados/);
    assert.equal(await db.sale.count({ where: { orderId: p.id } }), 0);
  });
  await t.test("conferência expirada e pessoa desativada não permitem confirmar", async () => {
    const fresh = await fixture(), expired = await service.prepare(fresh.input);
    await db.saleOrder.update({ where: { id: expired.id }, data: { expiresAt: new Date(0) } });
    await assert.rejects(service.confirm(expired.id), /expirou/);
    const prepared = await service.prepare(fresh.input);
    await db.authorizedPerson.update({ where: { id: people[1].id }, data: { active: false } });
    await assert.rejects(service.confirm(prepared.id), /ativos/);
    await db.authorizedPerson.update({ where: { id: people[1].id }, data: { active: true } });
  });
  await t.test("falha no storage não conclui nenhuma parte do pedido", async () => {
    const fresh = await fixture(), before = await db.sale.count();
    const broken = new OrderSaleService(db, { put: async () => { throw new Error("Falha storage simulada"); }, read: key => storage.read(key), remove: key => storage.remove(key) }, renderer, authorize);
    const prepared = await broken.prepare(fresh.input);
    await assert.rejects(broken.confirm(prepared.id), /Falha storage/);
    assert.equal(await db.sale.count(), before);
    assert.equal(await db.saleSnapshot.count({ where: { sale: { orderId: prepared.id } } }), 0);
    assert.equal(await db.saleDocument.count({ where: { orderId: prepared.id } }), 0);
  });
  await t.test("banco impede associar documento do pedido à venda de outro pedido", async () => {
    const otherSale = await db.sale.findFirstOrThrow({ where: { orderId: { not: prepared.id } } });
    await assert.rejects(db.saleDocument.create({ data: { saleId: otherSale.id, orderId: prepared.id, type: "PURCHASE_TERM", storageKey: "nao-existe.pdf", fileName: "teste.pdf", sizeBytes: 100, sha256: "a".repeat(64) } }), /same order/);
  });
  return { service, fixture, renderer, storage, directory, admin, collaborator, other, people, first, prepared, sales, document };
}
