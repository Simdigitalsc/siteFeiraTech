import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { PurchaseService } from "../../src/lib/purchase-service";

export async function checkSettingsHttp(db: PrismaClient, base: string, adminCookie: string, collaboratorCookie: string, collaboratorId: string) {
  const values = { companyName: " Empresa HTTP ", companyDocument: "12.345.678/0001-00", companyCity: " São José ", companyState: "rs", welcomeMessage: "Apresentação HTTP", paymentInstructions: "Pagamento HTTP", pickupInstructions: "Retirada HTTP", itWhatsapp: "+55 (48) 99999-1234", active: "on" };
  const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
  async function read() {
    const response = await fetch(base + "/admin/configuracoes", { headers: { Cookie: adminCookie } }); assert.equal(response.status, 200);
    const html = await response.text();
    const form = (html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g) ?? []).find(f => f.includes('name="companyName"')); assert.ok(form);
    for (const name of Object.keys(values)) {
      const field = (form.match(/<(?:input|textarea)\b[^>]*>/g) ?? []).find(f => f.includes(`name="${name}"`)); assert.ok(field, name); assert.ok(!/\b(?:readonly|disabled)(?:[\s=>])/i.test(field), `${name} editável`);
    }
    assert.ok(form.includes("Salvar configurações"));
    return form;
  }
  async function post(changes: Record<string, string> = {}, cookie = adminCookie) {
    const html = await read(), form = new FormData();
    for (const input of html.match(/<input\b[^>]*>/g) ?? []) {
      const name = input.match(/\bname="([^"]*)"/)?.[1]; if (name) form.set(decode(name), decode(input.match(/\bvalue="([^"]*)"/)?.[1] ?? ""));
    }
    Object.entries({ ...values, ...changes }).forEach(([name, value]) => form.set(name, value));
    return fetch(base + "/admin/configuracoes", { method: "POST", body: form, headers: { Cookie: cookie, Origin: base }, redirect: "manual" });
  }
  const original = await db.settings.findUnique({ where: { id: "fair" } });
  const snapshots = await db.saleSnapshot.findMany({ orderBy: { id: "asc" } });
  for (const cookie of ["", collaboratorCookie]) assert.ok([303, 307].includes((await post({}, cookie)).status));
  assert.deepEqual(await db.settings.findUnique({ where: { id: "fair" } }), original);
  const saved = await post({ fairName: "Não permitido" }); assert.equal(saved.status, 303);
  const success = await fetch(new URL(saved.headers.get("location")!, base), { headers: { Cookie: adminCookie } }); assert.ok((await success.text()).includes("Configurações atualizadas com sucesso."));
  const settings = await db.settings.findUniqueOrThrow({ where: { id: "fair" } });
  for (const [field, expected] of Object.entries({ companyName: "Empresa HTTP", companyDocument: values.companyDocument, companyCity: "São José", companyState: "RS", welcomeMessage: values.welcomeMessage, paymentInstructions: values.paymentInstructions, pickupInstructions: values.pickupInstructions, itWhatsapp: "5548999991234", active: true })) assert.equal(settings[field as keyof typeof settings], expected);
  if (original) assert.equal(settings.fairName, original.fairName);
  const invalid = await post({ itWhatsapp: "javascript:alert(1)" }); assert.equal(invalid.status, 200); assert.ok((await invalid.text()).includes("Informe código do país"));
  assert.deepEqual(await db.settings.findUniqueOrThrow({ where: { id: "fair" } }), settings);
  const product = await db.product.findFirstOrThrow({ where: { active: true, published: true, units: { some: { status: "AVAILABLE" } } } });
  const basket = new PurchaseService(db, async () => ({ ownerId: collaboratorId }));
  await basket.changeItem({ productId: product.id, quantity: 1 }, "set"); const review = await basket.review();
  const before = await db.purchaseRequest.count(), stock = await db.equipmentUnit.count({ where: { status: "AVAILABLE" } });
  assert.equal((await post({ active: "" })).status, 303);
  assert.equal((await db.settings.findUniqueOrThrow({ where: { id: "fair" } })).active, false);
  const catalogue = await fetch(base); assert.equal(catalogue.status, 200); assert.ok(decode(await catalogue.text()).includes(product.name));
  const checkout = await fetch(base + "/carrinho/conferir", { headers: { Cookie: collaboratorCookie } }); assert.ok((await checkout.text()).includes("temporariamente fechada"));
  await assert.rejects(basket.submit({ checkoutToken: review.checkoutToken }), /temporariamente fechada/);
  assert.equal(await db.purchaseRequest.count(), before);
  assert.equal((await post({ active: "on" })).status, 303);
  const reopened = await basket.review(); await basket.submit({ checkoutToken: reopened.checkoutToken });
  assert.equal(await db.purchaseRequest.count(), before + 1); assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), stock);
  assert.deepEqual(await db.saleSnapshot.findMany({ orderBy: { id: "asc" } }), snapshots);
  console.info("Configurações HTTP: oito campos editáveis, persistência, autorização, feedback, feira ativa/inativa e catálogo público validados.");
}
