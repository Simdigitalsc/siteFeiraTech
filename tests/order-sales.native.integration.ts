import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { PrismaClient } from "@prisma/client";
import { checkOrderSales } from "./fixtures/order-sale-checks";
import { OrderSaleService } from "../src/lib/order-sale-service";

test("pedido inteiro no PostgreSQL nativo: migration, concorrência e HTTP", { timeout: 240000 }, async t => {
  const schema = `ordercheck_${randomUUID().replaceAll("-", "")}`; assert.match(schema, /^ordercheck_[a-f0-9]{32}$/);
  const root = new PrismaClient(), url = new URL(process.env.DATABASE_URL!); url.searchParams.set("schema", schema); url.searchParams.set("connection_limit", "5");
  await root.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const db = new PrismaClient({ datasourceUrl: url.toString() }), otherConnection = new PrismaClient({ datasourceUrl: url.toString() }); let server: ChildProcess | undefined;
  t.after(async () => { if (server && server.exitCode === null) await new Promise<void>(resolve => { server!.once("exit", () => resolve()); server!.kill(); }); await otherConnection.$disconnect(); await db.$disconnect(); await root.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`); await root.$disconnect(); });
  const migration = spawn(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: url.toString() }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; migration.stdout.on("data", data => { log += data.toString(); }); migration.stderr.on("data", data => { log += data.toString(); });
  await new Promise<void>((resolve, reject) => { migration.once("error", reject); migration.once("exit", code => code === 0 ? resolve() : reject(new Error(log))); });
  await t.test("migration aplicada no PostgreSQL não apresenta drift do schema Prisma", async () => {
    const diff = spawn(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "diff", "--from-schema-datasource", "prisma/schema.prisma", "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"], { env: { ...process.env, DATABASE_URL: url.toString() }, stdio: ["ignore", "pipe", "pipe"] });
    let output = ""; diff.stdout.on("data", data => { output += data.toString(); }); diff.stderr.on("data", data => { output += data.toString(); });
    await new Promise<void>((resolve, reject) => { diff.once("error", reject); diff.once("exit", code => code === 0 ? resolve() : reject(new Error(output))); });
  });
  const version = await db.$queryRaw<{ version: string }[]>`SELECT version()`; console.info(version[0].version.split(" on ")[0]);
  const f = await checkOrderSales(t, db);
  await t.test("duas conexões nativas disputam as mesmas unidades sem duplicar pedidos ou documentos", async () => {
    const first = await f.fixture();
    const secondRequest = await db.purchaseRequest.create({ data: { collaboratorId: f.collaborator.id, status: "APPROVED", items: { create: first.request.items.map(item => ({ productId: item.productId, quantity: item.quantity, unitPriceSnapshot: item.unitPriceSnapshot })) } }, include: { items: true } });
    const secondInput = { ...first.input, requestId: secondRequest.id, units: first.input.units.map(unit => ({ ...unit, requestItemId: secondRequest.items.find(item => item.productId === first.request.items.find(item => item.id === unit.requestItemId)!.productId)!.id })) };
    const secondService = new OrderSaleService(otherConnection, f.storage, f.renderer, async () => ({ ownerId: f.admin.id }));
    const a = await f.service.prepare(first.input), b = await secondService.prepare(secondInput);
    const results = await Promise.allSettled([f.service.confirm(a.id), secondService.confirm(b.id)]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    const rejected = results.find(result => result.status === "rejected"); assert.ok(rejected?.status === "rejected"); assert.match(rejected.reason.message, /disponível|possui vendas/);
    const orders = [a.id, b.id], sales = await db.sale.findMany({ where: { orderId: { in: orders } }, include: { snapshot: true } });
    assert.equal(sales.length, 3); assert.ok(sales.every(sale => sale.snapshot));
    assert.equal(await db.saleDocument.count({ where: { orderId: { in: orders } } }), 1);
    assert.equal(await db.saleOrder.count({ where: { id: { in: orders }, confirmedAt: { not: null } } }), 1);
    assert.equal(await db.equipmentUnit.count({ where: { id: { in: first.units.map(unit => unit.id) }, status: "SOLD" } }), 3);
  });
  await t.test("todas as quantidades, inclusive duas unidades do mesmo produto, são obrigatórias", async () => {
    const first = await f.fixture(["10"], 2), item = first.request.items[0];
    await db.purchaseRequestItem.update({ where: { id: item.id }, data: { quantity: 2 } });
    const unit = await db.equipmentUnit.create({ data: { productId: item.productId, assetNumber: `EXTRA-${randomUUID()}`, accessories: "Cabo", condition: "Bom", operatingCondition: "Operante", knownDefects: "Nenhum" } });
    await assert.rejects(f.service.prepare(first.input), /todos/);
    const p = await f.service.prepare({ ...first.input, units: [...first.input.units, { requestItemId: item.id, equipmentUnitId: unit.id, totalValue: "10" }] });
    assert.equal((await f.service.confirm(p.id)).length, 2);
  });
  await t.test("duplo clique concorrente no mesmo pedido retorna as mesmas vendas", async () => {
    const fresh = await f.fixture(), prepared = await f.service.prepare(fresh.input);
    const secondService = new OrderSaleService(otherConnection, f.storage, f.renderer, async () => ({ ownerId: f.admin.id }));
    const [a, b] = await Promise.all([f.service.confirm(prepared.id), secondService.confirm(prepared.id)]);
    assert.deepEqual(a, b);
    assert.equal(await db.sale.count({ where: { orderId: prepared.id } }), 3);
    assert.equal(await db.saleDocument.count({ where: { orderId: prepared.id } }), 1);
  });
  await t.test("formulário, conferência, confirmação, documentos e autorização via HTTP real", async () => {
    const adminToken = randomBytes(32).toString("hex"), collaboratorToken = randomBytes(32).toString("hex"), otherToken = randomBytes(32).toString("hex");
    for (const [role, ownerId, token] of [["ADMIN", f.admin.id, adminToken], ["COLLABORATOR", f.collaborator.id, collaboratorToken], ["COLLABORATOR", f.other.id, otherToken]] as const) await db.session.create({ data: { role, ...(role === "ADMIN" ? { adminId: ownerId } : { collaboratorId: ownerId }), tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 600000) } });
    const port = await new Promise<number>(resolve => { const probe = createServer(); probe.listen(0, "127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); }); });
    const base = `http://127.0.0.1:${port}`, cookie = `ft_admin=${adminToken}`;
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env: { ...process.env, DATABASE_URL: url.toString(), APP_URL: base, NODE_ENV: "production", SESSION_COOKIE_SECURE: "false", DOCUMENT_STORAGE_PATH: f.directory }, stdio: ["ignore", "pipe", "pipe"] });
    let output = ""; server.stdout!.on("data", data => { output += data.toString(); }); server.stderr!.on("data", data => { output += data.toString(); });
    await new Promise<void>((resolve, reject) => { const timer = setInterval(() => { if (output.includes("Ready")) { clearTimeout(deadline); clearInterval(timer); resolve(); } }, 100); const deadline = setTimeout(() => { clearInterval(timer); reject(new Error(output)); }, 25000); });
    const fresh = await f.fixture(), prepared = await f.service.prepare(fresh.input), reviewPath = `/admin/vendas/conferencia-pedido/${prepared.id}`;
    for (const route of [`/admin/solicitacoes/${fresh.request.id}`, `/admin/solicitacoes/${fresh.request.id}/converter`, reviewPath]) {
      const response = await fetch(base + route, { headers: { Cookie: cookie } }), html = await response.text();
      assert.equal(response.status, 200); assert.ok(!html.includes("Não foi possível carregar esta página")); assert.ok(!html.includes('name="passwordHash"'));
      if (route.endsWith("/converter")) { assert.ok(html.includes("Termo e pagamento do pedido inteiro")); assert.equal((html.match(/name="installmentCount"/g) ?? []).length, 1); }
      if (route === reviewPath) { assert.ok(html.includes("534")); assert.ok(html.includes("178")); }
      for (const headers of [new Headers(), new Headers({ Cookie: `ft_collaborator=${collaboratorToken}` })]) assert.equal((await fetch(base + route, { headers, redirect: "manual" })).status, 307);
    }
    const review = await (await fetch(base + reviewPath, { headers: { Cookie: cookie } })).text();
    const htmlForm = (review.match(/<form\b[^>]*>[\s\S]*?<\/form>/g) ?? []).find(form => form.includes('name="conversionId"')); assert.ok(htmlForm);
    const form = new FormData();
    const decode = (value: string) => value.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
    for (const input of htmlForm.match(/<input\b[^>]*>/g) ?? []) { const name = input.match(/\bname="([^"]*)"/)?.[1]; if (name) form.set(decode(name), decode(input.match(/\bvalue="([^"]*)"/)?.[1] ?? "")); }
    form.set("acknowledged", "on");
    const response = await fetch(base + reviewPath, { method: "POST", headers: { Cookie: cookie, Origin: base }, body: form, redirect: "manual" });
    assert.equal(response.status, 303, await response.text());
    const doc = await db.saleDocument.findFirstOrThrow({ where: { orderId: prepared.id } });
    for (const [cookieValue, status] of [[cookie, 200], [`ft_collaborator=${collaboratorToken}`, 200], [`ft_collaborator=${otherToken}`, 404], ["", 404]] as const) {
      const pdf = await fetch(`${base}/documentos/${doc.id}`, { headers: { Cookie: cookieValue } }); assert.equal(pdf.status, status);
      if (status === 200) assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString(), "%PDF-");
    }
    const sales = await db.sale.findMany({ where: { orderId: prepared.id } });
    for (const sale of sales) { const html = await (await fetch(`${base}/admin/vendas/${sale.id}`, { headers: { Cookie: cookie } })).text(); assert.ok(html.includes("Termo do pedido")); assert.ok(html.includes(`/documentos/${doc.id}`)); assert.ok(!html.includes(doc.storageKey)); }
  });
});
