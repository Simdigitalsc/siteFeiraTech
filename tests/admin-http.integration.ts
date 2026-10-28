import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PurchaseService } from "../src/lib/purchase-service";
import { requestCode } from "../src/lib/request-utils";
import { SaleService } from "../src/lib/sale-service";
import { PurchaseTermRenderer } from "../src/lib/term-pdf";
import { LocalDocumentStorage } from "../src/lib/document-storage";
import { FinanceService } from "../src/lib/finance";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkAdminAccountHttp } from "./fixtures/admin-account-http-checks";
import { checkSettingsHttp } from "./fixtures/settings-http-checks";

async function freePort() {
  return new Promise<number>((resolve, reject) => {
    const probe = createServer(); probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => { const address = probe.address(); if (address && typeof address === "object") probe.close(() => resolve(address.port)); });
  });
}
async function command(args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (data) => { output += data.toString(); });
  child.stderr.on("data", (data) => { output += data.toString(); });
  await new Promise<void>((resolve, reject) => { child.once("error", reject); child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(output))); });
  return output;
}

test("migrations/seed reais por Prisma e páginas HTTP com perfis separados", { timeout: 120000 }, async (t) => {
  const pg = new PGlite();
  const dbPort = await freePort();
  const socket = new PGLiteSocketServer({ db: pg, port: dbPort, host: "127.0.0.1", maxConnections: 10 });
  await socket.start();
  const DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${dbPort}/postgres?connection_limit=1&sslmode=disable&pgbouncer=true&statement_cache_size=0`;
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL, NODE_ENV: "development", SEED_ADMIN_EMAIL: "admin@example.test", SEED_COLLABORATOR_EMAIL: "colaborador@example.test", SEED_PASSWORD: "Senha-ficticia-testes-2026!", PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK: "1" };
  const db = new PrismaClient({ datasourceUrl: DATABASE_URL });
  const directory = await mkdtemp(path.join(tmpdir(), "feiratech-http-terms-"));
  env.DOCUMENT_STORAGE_PATH = directory;
  const storage = new LocalDocumentStorage(directory);
  t.after(async () => { for (const key of await readdir(directory)) await storage.remove(key); await rmdir(directory); });
  t.after(async () => { await db.$disconnect(); await socket.stop(); await pg.close(); });
  const migrationOutput = await command(["node_modules/prisma/build/index.js", "migrate", "deploy"], env);
  assert.ok(migrationOutput.includes("applied") || migrationOutput.includes("aplicad"));
  console.info("Migrations aplicadas via Prisma ao PostgreSQL isolado de teste.");
  await command(["node_modules/tsx/dist/cli.mjs", "prisma/seed.ts"], env);
  await command(["node_modules/tsx/dist/cli.mjs", "prisma/seed.ts"], env);
  await command(["node_modules/prisma/build/index.js", "migrate", "diff", "--from-url", DATABASE_URL, "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"], env);
  assert.equal(await db.equipmentUnit.count(), 10);
  assert.equal(await db.purchaseRequest.count(), 1);
  assert.equal(await db.product.count(), 4);
  assert.equal(await db.sale.count(), 0);
  assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 8);
  console.info("Seed executado duas vezes; sem duplicar registros ou movimentar estoque.");

  const admin = await db.admin.findUniqueOrThrow({ where: { email: "admin@example.test" } });
  const collaborator = await db.collaborator.findUniqueOrThrow({ where: { email: "colaborador@example.test" } });
  const token = randomBytes(32).toString("hex");
  const collaboratorToken = randomBytes(32).toString("hex");
  for (const [role, ownerId, value] of [["ADMIN", admin.id, token], ["COLLABORATOR", collaborator.id, collaboratorToken]] as const) await db.session.create({ data: {
    role, ...(role === "ADMIN" ? { adminId: ownerId } : { collaboratorId: ownerId }),
    tokenHash: createHash("sha256").update(value).digest("hex"), expiresAt: new Date(Date.now() + 600000),
  } });
  const product = await db.product.findFirstOrThrow({ where: { category: "CELLPHONE" } });
  const unit = await db.equipmentUnit.findFirstOrThrow({ where: { productId: product.id } });
  const person = await db.authorizedPerson.findFirstOrThrow();
  const seededRequest = await db.purchaseRequest.findFirstOrThrow();
  const appPort = await freePort();
  const base = `http://127.0.0.1:${appPort}`;
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)], { env: { ...env, NODE_ENV: "production", SESSION_COOKIE_SECURE: "false", APP_URL: base }, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  server.stdout.on("data", (data) => { output += data.toString(); }); server.stderr.on("data", (data) => { output += data.toString(); });
  t.after(() => new Promise<void>((resolve) => { if (server.exitCode !== null) resolve(); else { server.once("exit", () => resolve()); server.kill(); } }));
  await new Promise<void>((resolve, reject) => {
    const deadline = setTimeout(() => { clearInterval(timer); reject(new Error("Servidor de teste não iniciou.")); }, 20000);
    const timer = setInterval(() => { if (output.includes("Ready")) { clearTimeout(deadline); clearInterval(timer); resolve(); } }, 100);
  });
  const cookie = `ft_admin=${token}`;
  const pages = [
    ["/admin", "Produtos esgotados"], ["/admin/produtos", "Gerenciar unidades"], ["/admin/produtos/novo", "Fotografias do produto"],
    [`/admin/produtos/${product.id}`, product.name], [`/admin/produtos/${product.id}/editar`, "Editar produto"],
    [`/admin/produtos/${product.id}/unidades`, "Unidades físicas"], [`/admin/produtos/${product.id}/unidades/nova`, "Nova unidade"],
    [`/admin/produtos/${product.id}/unidades/${unit.id}`, "Conservação"], [`/admin/produtos/${product.id}/unidades/${unit.id}/editar`, "Editar unidade"],
    ["/admin/colaboradores", "CPF"], ["/admin/colaboradores/novo", "Senha inicial"], [`/admin/colaboradores/${collaborator.id}`, "Histórico de solicitações"],
    [`/admin/colaboradores/${collaborator.id}/editar`, "Editar colaborador"], [`/admin/colaboradores/${collaborator.id}/senha`, "Redefinir senha"],
    ["/admin/pessoas-autorizadas", "Nova pessoa"], ["/admin/pessoas-autorizadas/novo", "Nova pessoa autorizada"],
    [`/admin/pessoas-autorizadas/${person.id}`, person.name], [`/admin/pessoas-autorizadas/${person.id}/editar`, "Editar pessoa autorizada"],
    ["/admin/solicitacoes", "Solicitações"], [`/admin/solicitacoes/${seededRequest.id}`, "Itens solicitados"],
    ["/admin/vendas", "Vendas"], ["/admin/configuracoes", "Configurações da feira"],
    ["/admin/dashboard-vendas", "Dashboard de Vendas"], ["/admin/relatorios", "Resumo"],
  ];
  for (const [url, expected] of pages) {
    const response = await fetch(`${base}${url}`, { headers: { Cookie: cookie }, redirect: "manual" });
    assert.equal(response.status, 200, url);
    const html = await response.text();
    assert.ok(html.includes(expected), `${url} deve conter ${expected}`);
    assert.ok(!html.includes("Não foi possível carregar esta página"), url);
    assert.ok(!html.includes("scrypt-v1$"), "Hash de senha não deve ser serializado");
    const anonymous = await fetch(`${base}${url}`, { redirect: "manual" });
    assert.equal(anonymous.status, 307, `${url} sem sessão`);
  }
  for (const headers of [{ Cookie: `ft_collaborator=${collaboratorToken}` }, { Cookie: `ft_admin=${"f".repeat(64)}` }]) {
    assert.equal((await fetch(`${base}/admin/produtos/novo`, { headers, redirect: "manual" })).status, 307);
  }
  assert.equal((await fetch(`${base}/carrinho`, { headers: { Cookie: cookie }, redirect: "manual" })).status, 307);
  const publicHome = await (await fetch(base)).text();
  assert.ok(publicHome.includes(product.name));
  assert.ok(!publicHome.includes("assetNumber")); assert.ok(!publicHome.includes("serialNumber")); assert.ok(!publicHome.includes("FICTICIO-"));
  const publicDetail = await (await fetch(`${base}/produtos/${product.id}`)).text();
  assert.ok(publicDetail.includes("Adicionar ao carrinho")); assert.ok(publicDetail.includes("condições específicas")); assert.ok(!publicDetail.includes("FICTICIO-"));
  const basket = new PurchaseService(db, async () => ({ ownerId: collaborator.id }));
  await basket.changeItem({ productId: product.id, quantity: 1 }, "add");
  const collaboratorCookie = { Cookie: `ft_collaborator=${collaboratorToken}` };
  for (const url of ["/carrinho", "/carrinho/conferir", "/minha-conta"]) {
    const response = await fetch(`${base}${url}`, { headers: collaboratorCookie, redirect: "manual" });
    assert.equal(response.status, 200, url);
    const html = await response.text();
    assert.ok(!html.includes(collaborator.cpf), "CPF deve estar mascarado");
    assert.ok(!html.includes("Não foi possível carregar esta página"), url);
    assert.equal((await fetch(`${base}${url}`, { redirect: "manual" })).status, 307, url);
  }
  const review = await basket.review();
  const submitted = await basket.submit({ checkoutToken: review.checkoutToken });
  const ownUrl = `/minha-conta/solicitacoes/${submitted.id}`;
  const own = await fetch(`${base}${ownUrl}`, { headers: collaboratorCookie });
  assert.ok((await own.text()).includes(requestCode(submitted.number)));
  const second = await db.collaborator.findUniqueOrThrow({ where: { email: "colaboradora2@example.test" } });
  const secondToken = randomBytes(32).toString("hex");
  await db.session.create({ data: { role: "COLLABORATOR", collaboratorId: second.id, tokenHash: createHash("sha256").update(secondToken).digest("hex"), expiresAt: new Date(Date.now() + 600000) } });
  const forbidden = await fetch(`${base}${ownUrl}`, { headers: { Cookie: `ft_collaborator=${secondToken}` } });
  const forbiddenHtml = await forbidden.text();
  assert.ok(!forbiddenHtml.includes(requestCode(submitted.number))); assert.ok(forbiddenHtml.includes("Página não encontrada"));
  assert.equal(await db.sale.count(), 0); assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 8);
  await db.purchaseRequest.update({ where: { id: submitted.id }, data: { status: "APPROVED" } });
  const item = await db.purchaseRequestItem.findFirstOrThrow({ where: { requestId: submitted.id } });
  const available = await db.equipmentUnit.findFirstOrThrow({ where: { productId: item.productId, status: "AVAILABLE" } });
  const people = await db.authorizedPerson.findMany({ where: { active: true }, take: 3 });
  const saleService = new SaleService(db, storage, new PurchaseTermRenderer(), async () => ({ ownerId: admin.id }));
  const conversion = await saleService.prepare({ requestItemId: item.id, saleDate: "2026-10-27", representativeId: people[0].id, witnessId: people[1].id, units: [{ equipmentUnitId: available.id, payment: { totalValue: item.unitPriceSnapshot.toFixed(2), installmentBalance: "0", installmentCount: 0, installmentValue: "0", firstInstallmentDate: "", paymentMethod: "PIX" } }] });
  for (const url of [`/admin/solicitacoes/${submitted.id}/converter/${item.id}`, `/admin/vendas/conferencia/${conversion.id}`]) {
    const response = await fetch(`${base}${url}`, { headers: { Cookie: cookie } }); const html = await response.text();
    assert.equal(response.status, 200); assert.ok(!html.includes("Não foi possível carregar esta página"));
    assert.ok(html.includes(url.includes("conferencia") ? "Confirmar venda e gerar termo" : "Revisar dados da venda"));
    assert.ok(!html.includes("Testemunha 1") && !html.includes("Testemunha 2"), "Fluxo novo exige somente uma testemunha");
  }
  const sales = await saleService.confirm(conversion.id);
  const document = await db.saleDocument.findFirstOrThrow({ where: { saleId: sales[0].id } });
  const finance=new FinanceService(db,async()=>({ownerId:admin.id}));
  const initialFinancial=await finance.report({});assert.equal(initialFinancial.totals.received,"0.00");
  const [payment]=await finance.receipts(sales[0].id);
  assert.equal(payment.status,"PENDING");
  await finance.changeReceipt({id:payment.id,action:"PAY",version:payment.updatedAt.toISOString(),confirmed:true,reason:""});
  for(const url of ["/admin/dashboard-vendas?financial=PAID","/admin/relatorios?financial=PAID"]){const response=await fetch(`${base}${url}`,{headers:{Cookie:cookie}});const html=await response.text();assert.equal(response.status,200);assert.ok(!html.includes("Não foi possível consultar"));assert.ok(html.includes("Valor recebido")||html.includes("Valor total vendido"));}
  for(const format of ["pdf","csv"]){
    const url=`/admin/relatorios/exportar?format=${format}&financial=PAID`;
    const response=await fetch(`${base}${url}`,{headers:{Cookie:cookie}});assert.equal(response.status,200);assert.match(response.headers.get("cache-control")??"",/no-store/);
    const bytes=Buffer.from(await response.arrayBuffer());if(format==="pdf")assert.equal(bytes.subarray(0,5).toString(),"%PDF-");else assert.ok(bytes.toString("utf8").includes("Valor recebido"));
    for(const headers of [new Headers(),new Headers(collaboratorCookie),new Headers({Cookie:`ft_collaborator=${secondToken}`})])assert.equal((await fetch(`${base}${url}`,{headers,redirect:"manual"})).status,307);
  }
  for(const url of ["/admin/dashboard-vendas","/admin/relatorios"])assert.equal((await fetch(`${base}${url}`,{headers:collaboratorCookie,redirect:"manual"})).status,307);
  for (const url of ["/admin/vendas", `/admin/vendas/${sales[0].id}`, `/admin/colaboradores/${collaborator.id}`, "/minha-conta"]) {
    const response = await fetch(`${base}${url}`, { headers: url === "/minha-conta" ? collaboratorCookie : { Cookie: cookie } }); const html = await response.text();
    assert.equal(response.status, 200, url); assert.ok(html.includes("Visualizar termo"), url); assert.ok(!html.includes("Não foi possível carregar esta página"), url);
    assert.ok(!html.includes(document.storageKey), "Chave privada não deve ser serializada");
  }
  for (const headers of [{ Cookie: cookie }, collaboratorCookie]) {
    const response = await fetch(`${base}/documentos/${document.id}?download=1`, { headers });
    assert.equal(response.status, 200); assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.match(response.headers.get("cache-control") ?? "", /no-store/); assert.match(response.headers.get("content-disposition") ?? "", /attachment/);
    const bytes = Buffer.from(await response.arrayBuffer()); assert.equal(createHash("sha256").update(bytes).digest("hex"), document.sha256);
  }
  for (const headers of [new Headers(), new Headers({ Cookie: `ft_collaborator=${secondToken}` })]) assert.equal((await fetch(`${base}/documentos/${document.id}`, { headers })).status, 404);
  for (const url of [`/storage/documents/${document.storageKey}`, `/documents/${document.storageKey}`, `/media/products/${document.storageKey}`]) {
    assert.equal((await fetch(`${base}${url}`, { headers: { Cookie: cookie } })).status, 404, "Arquivo privado não pode ser servido como recurso estático ou fotografia");
  }
  console.info("Conversão, conferência, vendas, históricos e PDFs autenticados/isolados verificados via HTTP.");
  await t.test("gestão de administradores e perfil via HTTP sem expor hashes", async () => {
    await checkAdminAccountHttp(db, base, admin.id, cookie, `ft_collaborator=${collaboratorToken}`);
  });
  await t.test("configurações editáveis, salvamento e feira ativa via HTTP", async () => {
    await checkSettingsHttp(db, base, cookie, `ft_collaborator=${collaboratorToken}`, collaborator.id);
  });
  await db.admin.update({ where: { id: admin.id }, data: { active: false } });
  assert.equal((await fetch(`${base}/admin/produtos`, { headers: { Cookie: cookie }, redirect: "manual" })).status, 307);
  console.info(`${pages.length} páginas administrativas, catálogo sem identificadores, carrinho/conferência/conta e isolamento de solicitações verificados.`);
});
