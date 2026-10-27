import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PurchaseService } from "../src/lib/purchase-service";
import { AdminRequestsService } from "../src/lib/admin-requests";
import { filterCatalog, isPublicProduct, maskCpf, requestCode, stockLabel, whatsappLink } from "../src/lib/request-utils";

test("catálogo público, filtros, máscara e WhatsApp usam apenas dados permitidos", () => {
  const visible = { active: true, published: true, name: "Moto", brand: "Motorola", model: "G32", price: "120.50" };
  assert.equal(isPublicProduct(visible), true);
  for (const overrides of [{ active: false }, { published: false }, { name: " " }, { brand: "" }, { model: " " }, { price: "-1" }, { price: "Infinity" }, { price: "NaN" }]) assert.equal(isPublicProduct({ ...visible, ...overrides }), false);
  assert.deepEqual([0, 1, 2, 3].map(stockLabel), ["Esgotado", "Últimas unidades", "Últimas unidades", "Disponível"]);
  const products = [{ ...visible, category: "CELLPHONE", stock: 2 }, { ...visible, name: "Monitor", brand: "Dell", model: "P22", category: "MONITOR", stock: 0, price: "90.00" }];
  assert.equal(filterCatalog(products, { query: "motorola g32", category: "", availability: "available", order: "" }).length, 1);
  assert.equal(filterCatalog(products, { query: "", category: "", availability: "", order: "low" })[0].name, "Monitor");
  assert.equal(filterCatalog(products, { query: "", category: "MONITOR", availability: "available", order: "high" }).length, 0);
  assert.equal(maskCpf("00000000191"), "***.***.001-**");
  assert.equal(requestCode(123), "FT-000123");
  const request = { number: 123, collaborator: { fullName: "Pessoa Fictícia", department: "TI" }, items: [{ name: "Moto G32", quantity: 2, unitPrice: "120.50" }], total: "241.00" };
  const link = whatsappLink("+55 (00) 00000-0000", request)!;
  assert.equal(new URL(link).origin, "https://wa.me");
  const message = new URL(link).searchParams.get("text")!;
  assert.ok(message.includes("FT-000123")); assert.ok(message.includes("2x Moto G32")); assert.ok(message.includes("241,00"));
  assert.ok(!message.includes("CPF"));
  for (const invalid of [null, "", "javascript:alert(1)", "https://evil.test", "123"]) assert.equal(whatsappLink(invalid, request), null);
});

test("carrinho e solicitações via Prisma sem reserva ou venda", { timeout: 120000 }, async (t) => {
  const pg = new PGlite();
  const root = new URL("../prisma/migrations/", import.meta.url);
  for (const dir of (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) await pg.exec(await readFile(new URL(`${dir.name}/migration.sql`, root), "utf8"));
  const port = await new Promise<number>((resolve, reject) => { const probe = createServer(); probe.once("error", reject); probe.listen(0, "127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); }); });
  const socket = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1" }); await socket.start();
  const db = new PrismaClient({ datasourceUrl: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?connection_limit=1&sslmode=disable` });
  t.after(async () => { await db.$disconnect(); await socket.stop(); await pg.close(); });
  for (const [id, cpf, active] of [["c1", "00000000191", true], ["c2", "00000000272", true], ["inactive", "00000000353", false]] as const) await db.collaborator.create({ data: { id, fullName: `Pessoa Fictícia ${id}`, cpf, email: `${id}@example.test`, department: "TI", phone: "00000000000", passwordHash: "fixture-hash", active } });
  await db.settings.create({ data: { id: "fair", welcomeMessage: "Bem-vindo", pickupInstructions: "Retirar na TI", itWhatsapp: "+55 (00) 00000-0000" } });
  for (const [id, quantity, published] of [["p1", 3, true], ["p2", 2, true], ["empty", 0, true], ["draft", 1, false]] as const) await db.product.create({ data: { id, name: `Produto ${id}`, brand: "Marca", model: "Modelo", category: "MONITOR", price: "120.50", description: "Usado", active: true, published, units: { create: Array.from({ length: quantity }, (_, i) => ({ serialNumber: `${id}-SERIAL-${i}`, assetNumber: null, accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Riscos" })) } } });
  const service = new PurchaseService(db, async () => ({ ownerId: "c1" }));
  const other = new PurchaseService(db, async () => ({ ownerId: "c2" }));
  const inactive = new PurchaseService(db, async () => ({ ownerId: "inactive" }));
  const admin = new AdminRequestsService(db, async () => ({ role: "ADMIN" }));

  await t.test("login obrigatório e usuário inativo bloqueado no serviço", async () => {
    const denied = new PurchaseService(db, async () => { throw new Error("Login obrigatório"); });
    await assert.rejects(denied.getCart(), /Login obrigatório/);
    await assert.rejects(denied.changeItem({ productId: "p1", quantity: 1 }, "add"), /Login obrigatório/);
    await assert.rejects(inactive.changeItem({ productId: "p1", quantity: 1 }, "add"), /inativo/);
  });
  await t.test("adiciona, altera, remove e limpa o carrinho sem misturar colaboradores", async () => {
    await service.changeItem({ productId: "p1", quantity: 1 }, "add");
    await service.changeItem({ productId: "p1", quantity: 1 }, "add");
    assert.equal((await service.getCart()).count, 2);
    assert.equal((await other.getCart()).count, 0);
    await service.changeItem({ productId: "p1", quantity: 1 }, "set");
    assert.equal((await service.getCart()).total, "120.50");
    await service.removeItem("p1"); assert.equal((await service.getCart()).count, 0);
    await service.changeItem({ productId: "p1", quantity: 1 }, "add"); await service.clearCart(); assert.equal((await service.getCart()).count, 0);
  });
  await t.test("bloqueia quantidades inválidas, preço manipulado, produto não publicado e esgotado", async () => {
    for (const quantity of [0, -1, 1.5, 1000, 4]) await assert.rejects(service.changeItem({ productId: "p1", quantity }, "add"));
    await assert.rejects(service.changeItem({ productId: "p1", quantity: 1, price: "0.01" }, "add"));
    await assert.rejects(service.changeItem({ productId: "draft", quantity: 1 }, "add"), /não está disponível/);
    await assert.rejects(service.changeItem({ productId: "empty", quantity: 1 }, "add"), /Há 0 unidades/);
    assert.equal((await service.getCart()).count, 0);
  });
  await t.test("estoque é revalidado no envio sem criar solicitação parcial", async () => {
    await service.changeItem({ productId: "p1", quantity: 1 }, "add");
    await service.changeItem({ productId: "p2", quantity: 2 }, "add");
    const review = await service.review();
    await db.equipmentUnit.updateMany({ where: { productId: "p2" }, data: { status: "INACTIVE" } });
    await assert.rejects(service.submit({ checkoutToken: review.checkoutToken }), /estoque.*alterado.*0 unidades/);
    assert.equal(await db.purchaseRequest.count(), 0);
    assert.equal((await service.getCart()).count, 3);
    await db.equipmentUnit.updateMany({ where: { productId: "p2" }, data: { status: "AVAILABLE" } });
    await service.clearCart();
  });
  await t.test("preço alterado exige nova conferência e nenhuma entrada de preço do cliente é aceita", async () => {
    await service.changeItem({ productId: "p1", quantity: 2 }, "add");
    const review = await service.review();
    await db.product.update({ where: { id: "p1" }, data: { price: "180.25" } });
    await assert.rejects(service.submit({ checkoutToken: review.checkoutToken }), /preços ou itens foram alterados/);
    await assert.rejects(service.submit({ checkoutToken: review.checkoutToken, price: "0.01" }));
    assert.equal(await db.purchaseRequest.count(), 0);
  });
  let requestId = "";
  await t.test("cria solicitação atômica com preço do banco, código único e envio idempotente", async () => {
    const beforeUnits = await db.equipmentUnit.findMany({ orderBy: { id: "asc" } });
    const review = await service.review();
    assert.equal(review.cart.total, "360.50");
    assert.equal((await service.review()).checkoutToken, review.checkoutToken);
    const result = await service.submit({ checkoutToken: review.checkoutToken }); requestId = result.id;
    assert.equal((await service.submit({ checkoutToken: review.checkoutToken })).id, result.id);
    const request = await db.purchaseRequest.findUniqueOrThrow({ where: { id: result.id }, include: { items: true } });
    assert.equal(request.status, "PENDING"); assert.ok(request.number > 0);
    assert.equal(request.items[0].quantity, 2); assert.equal(request.items[0].unitPriceSnapshot.toFixed(2), "180.25");
    assert.equal(await db.purchaseRequest.count(), 1);
    assert.equal((await service.getCart()).count, 0);
    assert.deepEqual(await db.equipmentUnit.findMany({ orderBy: { id: "asc" } }), beforeUnits);
    assert.equal(await db.sale.count(), 0); assert.equal(await db.saleSnapshot.count(), 0); assert.equal(await db.saleDocument.count(), 0);
    await db.product.update({ where: { id: "p1" }, data: { price: "999" } });
    assert.equal((await service.requestDetail(result.id))?.items[0].unitPrice, "180.25");
  });
  await t.test("histórico, detalhes e token de envio são isolados por colaborador", async () => {
    assert.equal((await service.account()).requests.length, 1); assert.equal((await other.account()).requests.length, 0);
    assert.equal(await other.requestDetail(requestId), null);
    const request = await db.purchaseRequest.findUniqueOrThrow({ where: { id: requestId } });
    await assert.rejects(other.submit({ checkoutToken: request.submissionKey! }), /não encontrada/);
    const detail = await service.requestDetail(requestId);
    assert.ok(detail?.whatsapp?.startsWith("https://wa.me/"));
    const text = new URL(detail!.whatsapp!).searchParams.get("text")!;
    assert.ok(text.includes(requestCode(request.number))); assert.ok(text.includes("360,50")); assert.ok(!text.includes("00000000191"));
  });
  await t.test("carrinho modificado, preço/publicação alterados, feira fechada e acesso inativo invalidam envio", async () => {
    await service.changeItem({ productId: "p1", quantity: 1 }, "add");
    const oldReview = await service.review();
    await service.changeItem({ productId: "p1", quantity: 2 }, "set");
    await assert.rejects(service.submit({ checkoutToken: oldReview.checkoutToken }), /conferência expirou ou o carrinho mudou/);
    const review = await service.review();
    await db.product.update({ where: { id: "p1" }, data: { published: false } });
    await assert.rejects(service.submit({ checkoutToken: review.checkoutToken }), /não está mais disponível/);
    await db.product.update({ where: { id: "p1" }, data: { published: true } });
    await db.settings.update({ where: { id: "fair" }, data: { active: false } });
    await assert.rejects(service.submit({ checkoutToken: review.checkoutToken }), /fechada/);
    await db.settings.update({ where: { id: "fair" }, data: { active: true } });
    await db.collaborator.update({ where: { id: "c1" }, data: { active: false } });
    await assert.rejects(service.submit({ checkoutToken: review.checkoutToken }), /inativo/);
    await db.collaborator.update({ where: { id: "c1" }, data: { active: true } });
    assert.equal(await db.purchaseRequest.count(), 1);
  });
  await t.test("conferência expira e envios repetidos simultâneos usam a mesma solicitação", async () => {
    const expired = await service.review();
    await db.cart.update({ where: { collaboratorId: "c1" }, data: { reviewedAt: new Date(Date.now() - 16 * 60 * 1000) } });
    await assert.rejects(service.submit({ checkoutToken: expired.checkoutToken }), /conferência expirou/);
    const current = await service.review();
    const results = await Promise.all([service.submit({ checkoutToken: current.checkoutToken }), service.submit({ checkoutToken: current.checkoutToken })]);
    assert.equal(results[0].id, results[1].id); assert.notEqual(results[0].id, requestId);
    assert.equal(await db.purchaseRequest.count(), 2);
  });
  await t.test("admin lista e altera status sem converter em venda nem reservar unidade", async () => {
    const list = await admin.list({ q: requestCode((await db.purchaseRequest.findUniqueOrThrow({ where: { id: requestId } })).number) });
    assert.equal(list.count, 1); assert.equal(list.requests[0].total, "360.50");
    const before = await db.equipmentUnit.findMany({ orderBy: { id: "asc" } });
    for (const status of ["APPROVED", "REJECTED", "CANCELLED", "PENDING"]) {
      const request = await admin.detail(requestId);
      await admin.changeStatus({ id: requestId, version: request!.updatedAt.toISOString(), status });
      assert.equal((await service.requestDetail(requestId))?.status, status);
    }
    assert.deepEqual(await db.equipmentUnit.findMany({ orderBy: { id: "asc" } }), before);
    assert.equal(await db.sale.count(), 0);
    const denied = new AdminRequestsService(db, async () => { throw new Error("Sem acesso admin"); });
    await assert.rejects(denied.list({}), /Sem acesso admin/);
    await assert.rejects(denied.changeStatus({}), /Sem acesso admin/);
    assert.equal((await admin.list({ status: "APPROVED" })).count, 0);
  });
});
