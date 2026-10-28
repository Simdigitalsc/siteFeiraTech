import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { AdminAccountService } from "../../src/lib/admin-account-service";
import { authenticateCredentials, issueAdminSession } from "../../src/lib/auth-credentials";
import { hashPassword, verifyPassword } from "../../src/lib/password";

const original = "Senha-exclusiva-testes-2026!", changed = "Outra-senha-exclusiva-2026!";
export async function checkAdminAccounts(t: TestContext, db: PrismaClient, nativeUrl?: string) {
  let sequence = 0;
  const identity = async (id: string) => {
    const session = await db.session.create({ data: { role: "ADMIN", adminId: id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 600000) } });
    return { ownerId: id, id: session.id };
  };
  const fixture = async (active = true) => {
    const value = await db.admin.create({ data: { name: "Administrador fixture", email: `fixture-${++sequence}@example.test`, active, passwordHash: await hashPassword(original) } });
    const actor = await identity(value.id);
    return { ...value, actor, service: new AdminAccountService(db, async () => actor) };
  };
  const root = await fixture();
  const service = root.service;
  const version = async (id: string) => (await db.admin.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();
  const input = () => ({ name: "Administrador de Teste", email: `created-${++sequence}@example.test`, active: true, password: original, confirmPassword: original });

  await t.test("todas as operações exigem autorização e sessão administrativa ainda ativa", async () => {
    const denied = new AdminAccountService(db, async () => { throw new Error("Sem autorização"); });
    for (const call of [() => denied.list({}), () => denied.detail("x"), () => denied.profile(), () => denied.create({}), () => denied.edit("x", {}), () => denied.setActive("x", {}), () => denied.resetPassword("x", {}), () => denied.updateProfile({}), () => denied.changeOwnPassword({})]) await assert.rejects(call, /Sem autorização/);
    await assert.rejects(new AdminAccountService(db, async () => ({ ownerId: root.id, id: "sessao-forjada" })).create(input()), /sessão/);
  });
  await t.test("cria com lowercase, hash seguro, confirmação e auditoria sem segredos", async () => {
    const saved = await service.create({ ...input(), email: " NOVO@EXAMPLE.TEST " });
    assert.equal(saved.email, "novo@example.test"); assert.ok(!("passwordHash" in saved)); assert.ok(!("credentialVersion" in saved));
    const raw = await db.admin.findUniqueOrThrow({ where: { id: saved.id } });
    assert.notEqual(raw.passwordHash, original); assert.ok(await verifyPassword(original, raw.passwordHash));
    const event = await db.adminAuditEvent.findFirstOrThrow({ where: { targetAdminId: saved.id } });
    assert.equal(event.actorAdminId, root.id); assert.equal(event.action, "CREATE"); assert.ok(!JSON.stringify(event).includes(original));
    await assert.rejects(service.create({ ...input(), confirmPassword: "diferente" }));
    await assert.rejects(service.create({ ...input(), password: "curta", confirmPassword: "curta" }));
    await assert.rejects(service.create({ ...input(), passwordHash: "forjado" }));
  });
  await t.test("e-mail duplicado é rejeitado sem criação ou evento parcial", async () => {
    const count = await db.admin.count(), events = await db.adminAuditEvent.count();
    await assert.rejects(service.create({ ...input(), email: "NOVO@example.test" }));
    assert.equal(await db.admin.count(), count); assert.equal(await db.adminAuditEvent.count(), events);
  });
  await t.test("admin ativo entra; inativo e senha inválida não autenticam", async () => {
    assert.equal((await authenticateCredentials(db, "ADMIN", root.email, original))?.id, root.id);
    assert.equal(await authenticateCredentials(db, "ADMIN", root.email, "incorreta"), null);
    const inactive = await fixture(false);
    assert.equal(await authenticateCredentials(db, "ADMIN", inactive.email, original), null);
  });
  await t.test("edição valida versão, unicidade e campos; mudança de e-mail revoga sessões", async () => {
    const target = await fixture();
    const v = await version(target.id);
    const saved = await service.edit(target.id, { name: "Administrador Editado", email: " EDITADO@example.test ", active: true, version: v });
    assert.equal(saved.email, "editado@example.test"); assert.equal(await db.session.count({ where: { adminId: target.id } }), 0);
    await assert.rejects(service.edit(target.id, { name: "Nome obsoleto", email: target.email, active: true, version: v }), /alterado/);
    await assert.rejects(service.edit(root.id, { name: root.name, email: "outro@example.test", active: true, version: await version(root.id) }), /próprio e-mail/);
    await assert.rejects(service.updateProfile({ name: "Perfil seguro", version: await version(root.id), email: "nao@example.test" }));
    await service.updateProfile({ name: "Perfil seguro", version: await version(root.id) });
    assert.equal((await service.profile())?.name, "Perfil seguro");
  });
  await t.test("senha atual errada, reutilização e confirmação falham sem mudar hash ou sessões", async () => {
    const target = await fixture(); const before = await db.admin.findUniqueOrThrow({ where: { id: target.id } });
    await assert.rejects(target.service.changeOwnPassword({ currentPassword: "errada", password: changed, confirmPassword: changed }), /atual incorreta/);
    await assert.rejects(target.service.changeOwnPassword({ currentPassword: original, password: original, confirmPassword: original }), /diferente/);
    await assert.rejects(target.service.changeOwnPassword({ currentPassword: original, password: changed, confirmPassword: "outra" }));
    assert.equal((await db.admin.findUniqueOrThrow({ where: { id: target.id } })).passwordHash, before.passwordHash);
    assert.equal(await db.session.count({ where: { adminId: target.id } }), 1);
  });
  await t.test("troca própria senha revoga todas as sessões, bloqueia login antigo e audita", async () => {
    const target = await fixture(); await identity(target.id);
    await target.service.changeOwnPassword({ currentPassword: original, password: changed, confirmPassword: changed });
    assert.equal(await db.session.count({ where: { adminId: target.id } }), 0);
    assert.equal(await authenticateCredentials(db, "ADMIN", target.email, original), null);
    assert.equal((await authenticateCredentials(db, "ADMIN", target.email, changed))?.id, target.id);
    assert.equal((await db.adminAuditEvent.findFirstOrThrow({ where: { targetAdminId: target.id } })).action, "CHANGE_PASSWORD");
    await assert.rejects(target.service.updateProfile({ name: "Sessão antiga", version: await version(target.id) }), /sessão/);
  });
  await t.test("redefinição de outro admin revoga sessões e credencial verificada antes da troca", async () => {
    const target = await fixture(); await identity(target.id);
    const verified = await authenticateCredentials(db, "ADMIN", target.email, original); assert.ok(verified?.credentialVersion !== undefined);
    await service.resetPassword(target.id, { password: changed, confirmPassword: changed, version: await version(target.id) });
    assert.equal(await db.session.count({ where: { adminId: target.id } }), 0);
    assert.equal(await authenticateCredentials(db, "ADMIN", target.email, original), null);
    const fresh = await authenticateCredentials(db, "ADMIN", target.email, changed); assert.ok(fresh?.credentialVersion !== undefined);
    await assert.rejects(issueAdminSession(db, { ownerId: target.id, credentialVersion: verified.credentialVersion, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + 60000) }), /expiradas/);
    const issued = await issueAdminSession(db, { ownerId: target.id, credentialVersion: fresh.credentialVersion, tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"), expiresAt: new Date(Date.now() + 60000) });
    assert.ok(issued.id);
    assert.equal((await db.adminAuditEvent.findFirstOrThrow({ where: { targetAdminId: target.id } })).action, "RESET_PASSWORD");
    await assert.rejects(service.resetPassword(root.id, { password: changed, confirmPassword: changed, version: await version(root.id) }), /senha atual/);
  });
  await t.test("desativar revoga sessões e impede login; reativar permite novo login", async () => {
    const target = await fixture();
    await service.setActive(target.id, { active: false, version: await version(target.id) });
    assert.equal(await db.session.count({ where: { adminId: target.id } }), 0);
    assert.equal(await authenticateCredentials(db, "ADMIN", target.email, original), null);
    await assert.rejects(target.service.list({ q: "", status: "", page: 1 }), /sessão/);
    await identity(target.id); // Simula sessão legada já inválida enquanto a conta está inativa.
    await service.setActive(target.id, { active: true, version: await version(target.id) });
    assert.equal((await authenticateCredentials(db, "ADMIN", target.email, original))?.id, target.id);
    assert.equal(await db.session.count({ where: { adminId: target.id } }), 0, "reativar não restaura sessões antigas");
  });
  await t.test("não permite auto-desativação, inclusive pelo formulário de edição", async () => {
    await assert.rejects(service.setActive(root.id, { active: false, version: await version(root.id) }), /si mesmo/);
    const before = await db.admin.findUniqueOrThrow({ where: { id: root.id } });
    await assert.rejects(service.edit(root.id, { name: before.name, email: before.email, active: false, version: before.updatedAt.toISOString() }), /si mesmo/);
    assert.equal((await db.admin.findUniqueOrThrow({ where: { id: root.id } })).active, true);
  });
  await t.test("busca, filtro, detalhe e auditoria não expõem hash ou senhas", async () => {
    const list = await service.list({ q: "NOVO@", status: "active", page: 1 }); assert.equal(list.total, 1);
    const detail = await service.detail(list.items[0].id);
    for (const secret of ["passwordHash", "scrypt-v1$", original, changed]) assert.ok(!JSON.stringify({ list, detail }).includes(secret));
  });
  await t.test("auditoria é append-only e impede exclusão física de admin com histórico", async () => {
    const event = await db.adminAuditEvent.findFirstOrThrow();
    await assert.rejects(db.adminAuditEvent.update({ where: { id: event.id }, data: { metadata: { alterado: true } } }), /append-only/);
    await assert.rejects(db.adminAuditEvent.delete({ where: { id: event.id } }), /append-only/);
    await assert.rejects(db.$executeRawUnsafe('TRUNCATE "AdminAuditEvent"'), /append-only/);
    await assert.rejects(db.admin.delete({ where: { id: event.targetAdminId } }));
  });
  if (nativeUrl) await t.test("duas conexões PostgreSQL nativas não conseguem desativar simultaneamente as duas últimas contas", async () => {
    const second = new PrismaClient({ datasourceUrl: nativeUrl });
    try {
      await db.admin.updateMany({ data: { active: false } });
      const a = await fixture(), b = await fixture();
      const other = new AdminAccountService(second, async () => b.actor);
      const results = await Promise.allSettled([
        a.service.setActive(b.id, { active: false, version: b.updatedAt.toISOString() }),
        other.setActive(a.id, { active: false, version: a.updatedAt.toISOString() }),
      ]);
      assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
      assert.equal(await db.admin.count({ where: { active: true } }), 1);
    } finally { await second.$disconnect(); await db.admin.update({ where: { id: root.id }, data: { active: true } }); }
  });
  await t.test("último administrador ativo permanece ativo", async () => {
    await db.admin.updateMany({ where: { id: { not: root.id } }, data: { active: false } });
    await assert.rejects(service.setActive(root.id, { active: false, version: await version(root.id) }), /último administrador/);
    assert.equal(await db.admin.count({ where: { active: true } }), 1);
  });
}
