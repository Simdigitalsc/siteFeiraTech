import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { PurchaseService } from "../src/lib/purchase-service";
import { AdminRequestsService } from "../src/lib/admin-requests";
import { LocalImageStorage, prepareProductImage } from "../src/lib/image-storage";
import { SaleService } from "../src/lib/sale-service";
import { LocalDocumentStorage } from "../src/lib/document-storage";
import { PurchaseTermRenderer } from "../src/lib/term-pdf";

const base = "http://app:3000";
const origin = "http://45.235.54.130:3001";
const host = new URL(origin).host;
const password = process.env.DEPLOYCHECK_PASSWORD;
const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
assert.equal(database.pathname, "/feiratech_deploycheck", "Recusado fora do banco descartável de homologação");
assert.equal(database.username, "deploycheck");
assert.ok(password && password.length >= 32);
const db = new PrismaClient();
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const headers = (cookie = "") => ({ host, "x-forwarded-host": host, ...(cookie ? { cookie } : {}) });
async function page(path: string, cookie = "") {
  const r = await fetch(base + path, { headers: headers(cookie), redirect: "manual" });
  assert.equal(r.status, 200, path);
  const html = await r.text();
  assert.ok(!html.includes("Application error") && !html.includes("Não foi possível carregar esta página"), path);
  return html;
}
async function post(path: string, selector: string, values: Record<string, string>, cookie = "") {
  const html = await page(path, cookie);
  const formHtml = (html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g) ?? []).find(f => f.includes(`name="${selector}"`));
  assert.ok(formHtml, `Formulário ${selector} em ${path}`);
  const form = new FormData();
  for (const input of formHtml.match(/<input\b[^>]*>/g) ?? []) {
    const name = input.match(/\bname="([^"]*)"/)?.[1];
    if (name) form.set(decode(name), decode(input.match(/\bvalue="([^"]*)"/)?.[1] ?? ""));
  }
  assert.ok([...form.keys()].some(k => k.startsWith("$ACTION_")), "Metadados da Server Action");
  Object.entries(values).forEach(([k, v]) => form.set(k, v));
  return fetch(base + path, { method: "POST", body: form, headers: { ...headers(cookie), origin }, redirect: "manual" });
}
function session(r: Response, role: "admin" | "collaborator") {
  assert.equal(r.status, 303, "Autenticação deve redirecionar");
  const value = r.headers.getSetCookie().find(v => v.startsWith(`ft_${role}=`));
  assert.ok(value?.includes("HttpOnly") && /SameSite=lax/i.test(value) && !/;\s*Secure/i.test(value), "Cookie HTTP temporário mantém HttpOnly e SameSite");
  return value!.split(";")[0];
}
function cpf(base: string) {
  let value = base;
  for (const length of [9, 10]) {
    const sum = [...value].reduce((s, d, i) => s + Number(d) * (length + 1 - i), 0);
    const digit = (sum * 10) % 11;
    value += digit === 10 ? "0" : String(digit);
  }
  return value;
}
async function main() {
  const verify = process.argv.includes("--verify");
  if (!verify) {
    assert.equal(await db.admin.count(), 0, "A inicialização exige banco de teste vazio");
    await db.admin.create({ data: { name: "Admin homologação", email: "deploy-admin@example.test", passwordHash: await hashPassword(password!) } });
    await db.settings.create({ data: { id: "fair", welcomeMessage: "Homologação isolada", pickupInstructions: "Somente testes", companyName: "Sim Digital" } });
    const product = await db.product.create({ data: { name: "Produto homologação deploy", brand: "Marca teste", model: "Modelo teste", category: "MONITOR", price: "180.00", published: true, description: "Produto exclusivamente do banco descartável" } });
    for (let i = 1; i <= 2; i++) await db.equipmentUnit.create({ data: { productId: product.id, assetNumber: `DEPLOY-TEST-${i}`, accessories: "Cabo", condition: "Usado", operatingCondition: "Funcionando", knownDefects: "Sem defeitos no fixture" } });
    for (let i = 1; i <= 2; i++) await db.authorizedPerson.create({ data: { name: `Responsável teste ${i}`, cpf: cpf(`98765432${i}`), role: "TI" } });
    const imageStorage = new LocalImageStorage();
    const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: "white" } }).png().toBuffer();
    const bytes = await prepareProductImage({ type: "image/png", size: png.length, arrayBuffer: async () => Uint8Array.from(png).buffer });
    const image = await imageStorage.put(bytes);
    await db.productImage.create({ data: { productId: product.id, url: image.url, storageKey: image.key, alt: "Imagem homologação" } });
    for (let i = 1; i <= 2; i++) {
      const registered = await post("/cadastro", "email", { fullName: `Colaborador homologação ${i}`, email: `deploy-${i}@example.test`, cpf: cpf(`12345678${i}`), department: "Homologação", phone: "48999999999", password: password!, confirmPassword: password!, next: "/carrinho" });
      session(registered, "collaborator");
    }
    console.info("OK: cadastro real por Server Action, produto, duas unidades e fotografia isolados.");
  }
  const admin = await db.admin.findUniqueOrThrow({ where: { email: "deploy-admin@example.test" } });
  const collaborator = await db.collaborator.findUniqueOrThrow({ where: { email: "deploy-1@example.test" } });
  const adminCookie = session(await post("/admin/login", "email", { email: admin.email, password: password! }), "admin");
  const ownCookie = session(await post("/entrar", "email", { email: collaborator.email, password: password!, next: "/carrinho" }), "collaborator");
  const otherCookie = session(await post("/entrar", "email", { email: "deploy-2@example.test", password: password!, next: "/carrinho" }), "collaborator");
  const product = await db.product.findFirstOrThrow();
  if (!verify) {
    const added = await post(`/produtos/${product.id}`, "productId", { productId: product.id, quantity: "1" }, ownCookie);
    assert.equal(added.status, 200);
    assert.equal(await db.cartItem.count(), 1);
    await page("/carrinho", ownCookie); await page("/carrinho/conferir", ownCookie);
    const basket = new PurchaseService(db, async () => ({ ownerId: collaborator.id }));
    const review = await basket.review();
    const request = await basket.submit({ checkoutToken: review.checkoutToken });
    assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 2);
    await page(`/minha-conta/solicitacoes/${request.id}`, ownCookie);
    const savedRequest = await db.purchaseRequest.findUniqueOrThrow({ where: { id: request.id } });
    await new AdminRequestsService(db, async () => ({ ownerId: admin.id })).changeStatus({ id: request.id, status: "APPROVED", version: savedRequest.updatedAt.toISOString() });
    const item = await db.purchaseRequestItem.findFirstOrThrow({ where: { requestId: request.id } });
    const unit = await db.equipmentUnit.findFirstOrThrow({ where: { status: "AVAILABLE" } });
    const people = await db.authorizedPerson.findMany({ orderBy: { name: "asc" } });
    const payload = { requestItemId: item.id, saleDate: "2026-10-28", representativeId: people[0].id, witnessId: people[1].id, units: [{ equipmentUnitId: unit.id, payment: { totalValue: "180.00", installmentBalance: "0", installmentCount: 0, installmentValue: "0", firstInstallmentDate: "", paymentMethod: "PIX" } }] };
    await page(`/admin/solicitacoes/${request.id}/converter/${item.id}`, adminCookie);
    const conversion = await new SaleService(db, new LocalDocumentStorage(), new PurchaseTermRenderer(), async () => ({ ownerId: admin.id })).prepare(payload);
    const confirmed = await post(`/admin/vendas/conferencia/${conversion.id}`, "conversionId", { conversionId: conversion.id, acknowledged: "on" }, adminCookie);
    assert.equal(confirmed.status, 303, "Confirmação de venda pela Server Action");
    console.info("OK: carrinho HTTP, solicitação sem baixa, aprovação/conferência pelos serviços existentes e confirmação HTTP.");
  }
  for (const path of ["/admin", "/admin/produtos", "/admin/solicitacoes", "/admin/vendas", "/admin/configuracoes", "/admin/dashboard-vendas", "/admin/relatorios"]) await page(path, adminCookie);
  await page("/minha-conta", ownCookie);
  assert.equal(await db.sale.count(), 1); assert.equal(await db.saleSnapshot.count(), 1); assert.equal(await db.saleDocument.count(), 1);
  assert.equal(await db.equipmentUnit.count({ where: { status: "SOLD" } }), 1);
  assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 1);
  const document = await db.saleDocument.findFirstOrThrow();
  const stored = await readFile(`${process.env.DOCUMENT_STORAGE_PATH}/${document.storageKey}`);
  assert.equal(createHash("sha256").update(stored).digest("hex"), document.sha256);
  for (const cookie of [adminCookie, ownCookie]) {
    const pdf = await fetch(`${base}/documentos/${document.id}`, { headers: headers(cookie) });
    assert.equal(pdf.status, 200); assert.equal(pdf.headers.get("content-type"), "application/pdf");
    const data = Buffer.from(await pdf.arrayBuffer()); assert.equal(data.subarray(0, 5).toString(), "%PDF-");
    assert.equal(createHash("sha256").update(data).digest("hex"), document.sha256);
  }
  for (const cookie of ["", otherCookie]) assert.equal((await fetch(`${base}/documentos/${document.id}`, { headers: headers(cookie), redirect: "manual" })).status, 404);
  assert.equal((await fetch(`${base}/storage/documents/${document.storageKey}`)).status, 404);
  const image = await db.productImage.findFirstOrThrow();
  assert.equal((await fetch(base + image.url)).status, 200);
  console.info(`OK: ${verify ? "após restart, " : ""}venda/snapshot/unidade SOLD, foto e PDF persistidos; admin/dono autorizados, outro colaborador/anônimo bloqueados.`);
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
