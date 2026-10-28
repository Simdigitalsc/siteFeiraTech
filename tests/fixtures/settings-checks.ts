import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { randomBytes } from "node:crypto";
import type { PrismaClient, Settings } from "@prisma/client";
import { SettingsService } from "../../src/lib/settings-service";
import { PurchaseService } from "../../src/lib/purchase-service";

export const settingsInput = (value?: Settings) => ({ companyName: value?.companyName ?? "Empresa de teste", companyDocument: value?.companyDocument ?? "", companyCity: value?.companyCity ?? "Florianópolis", companyState: value?.companyState ?? "SC", welcomeMessage: value?.welcomeMessage ?? "Bem-vindo", paymentInstructions: value?.paymentInstructions ?? "Pagamento confirmado pela TI", pickupInstructions: value?.pickupInstructions ?? "Retirada na TI", itWhatsapp: value?.itWhatsapp ?? "", active: value?.active ?? false, version: value?.updatedAt.toISOString() ?? "" });
export async function checkSettings(t: TestContext, db: PrismaClient) {
  const admin = await db.admin.create({ data: { name: "Administrador configurações", email: "settings-admin@example.test", passwordHash: "fixture-unused" } });
  const session = await db.session.create({ data: { role: "ADMIN", adminId: admin.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 600000) } });
  const service = new SettingsService(db, async () => ({ ownerId: admin.id, id: session.id }));
  const save = async (changes: Record<string, unknown>) => service.save({ ...settingsInput(await db.settings.findUniqueOrThrow({ where: { id: "fair" } })), ...changes });
  await t.test("configurações exigem administrador antes de validar ou gravar", async () => {
    await assert.rejects(new SettingsService(db, async () => { throw new Error("Não autorizado"); }).save({}), /Não autorizado/);
    assert.equal(await db.settings.count(), 0);
  });
  await t.test("primeiro salvamento cria Settings sem seed e mantém o status escolhido", async () => {
    const value = await service.save(settingsInput());
    assert.equal(value.id, "fair"); assert.equal(value.active, false); assert.equal(value.companyDocument, null); assert.equal(value.itWhatsapp, null);
  });
  for (const [field, input, expected] of [
    ["companyName", " Empresa Editada ", "Empresa Editada"], ["companyDocument", " 12.345.678/0001-00 ", "12.345.678/0001-00"],
    ["companyCity", " São José ", "São José"], ["companyState", "rs", "RS"], ["welcomeMessage", " Apresentação editada ", "Apresentação editada"],
    ["paymentInstructions", " Pagar conforme orientação ", "Pagar conforme orientação"], ["pickupInstructions", " Retirar após confirmação ", "Retirar após confirmação"], ["itWhatsapp", "+55 (48) 99999-1234", "5548999991234"],
  ] as const) await t.test(`edita ${field} e persiste o valor normalizado`, async () => {
    await save({ [field]: input });
    assert.equal((await db.settings.findUniqueOrThrow({ where: { id: "fair" } }))[field], expected);
  });
  await t.test("validação, campos não permitidos e versão antiga não causam alterações parciais", async () => {
    const before = await db.settings.findUniqueOrThrow({ where: { id: "fair" } });
    for (const changes of [{ companyName: "" }, { companyState: "S" }, { itWhatsapp: "https://invalid.test" }, { id: "outro" }, { fairName: "Não permitido" }, { active: "false" }]) await assert.rejects(save(changes));
    await assert.rejects(save({ version: "2000-01-01T00:00:00.000Z" }), /alteradas/);
    assert.deepEqual(await db.settings.findUniqueOrThrow({ where: { id: "fair" } }), before);
    await save({ companyDocument: " ", itWhatsapp: " " });
    const cleared = await db.settings.findUniqueOrThrow({ where: { id: "fair" } }); assert.equal(cleared.companyDocument, null); assert.equal(cleared.itWhatsapp, null); assert.equal(cleared.fairName, before.fairName);
  });
  const collaborator = await db.collaborator.create({ data: { fullName: "Colaborador configurações", email: "settings-collaborator@example.test", cpf: "12345678909", phone: "48999999999", department: "Teste", passwordHash: "fixture-unused" } });
  const product = await db.product.create({ data: { name: "Produto configurações", brand: "Teste", model: "Teste", category: "MONITOR", published: true, price: "100.00", description: "Fixture", units: { create: { assetNumber: "SETTINGS-TEST", accessories: "Cabo", condition: "Bom", operatingCondition: "Funcionando", knownDefects: "Nenhum" } } } });
  const basket = new PurchaseService(db, async () => ({ ownerId: collaborator.id }));
  await t.test("ativar feira permite uma nova solicitação sem baixar estoque", async () => {
    await save({ active: true }); await basket.changeItem({ productId: product.id, quantity: 1 }, "add");
    const review = await basket.review(); await basket.submit({ checkoutToken: review.checkoutToken });
    assert.equal(await db.purchaseRequest.count(), 1); assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 1);
  });
  await t.test("desativar bloqueia conferência/envio sem ocultar produtos nem modificar vendas ou estoque", async () => {
    await basket.changeItem({ productId: product.id, quantity: 1 }, "add"); const review = await basket.review();
    const before = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    await save({ active: false });
    await assert.rejects(basket.review(), /temporariamente fechada/); await assert.rejects(basket.submit({ checkoutToken: review.checkoutToken }), /temporariamente fechada/);
    assert.equal(await db.purchaseRequest.count(), 1); assert.equal(await db.sale.count(), 0);
    assert.deepEqual(await db.product.findUniqueOrThrow({ where: { id: product.id } }), before);
    assert.equal(await db.equipmentUnit.count({ where: { status: "AVAILABLE" } }), 1);
  });
  await t.test("sessão revogada, expirada, colaborador e admin inativo não salvam", async () => {
    for (const id of ["revogada", (await db.session.create({ data: { role: "ADMIN", adminId: admin.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(0) } })).id, (await db.session.create({ data: { role: "COLLABORATOR", collaboratorId: collaborator.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 600000) } })).id]) await assert.rejects(new SettingsService(db, async () => ({ ownerId: admin.id, id })).save(settingsInput(await db.settings.findUniqueOrThrow({ where: { id: "fair" } }))), /sessão/);
    await db.admin.update({ where: { id: admin.id }, data: { active: false } }); await assert.rejects(save({ active: true }), /sessão/); await db.admin.update({ where: { id: admin.id }, data: { active: true } });
    assert.equal((await db.settings.findUniqueOrThrow({ where: { id: "fair" } })).active, false);
  });
  return { admin, collaborator, product };
}
