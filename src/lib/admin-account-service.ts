import { Prisma, type PrismaClient, type AdminAuditAction } from "@prisma/client";
import { z } from "zod";
import { hashPassword, verifyPassword } from "./password";
import { accountCreateSchema, accountEditSchema, accountIdSchema, accountListSchema, accountResetSchema, accountStatusSchema, ownPasswordSchema, ownProfileSchema } from "./admin-account-validation";

export class AdminAccountError extends Error {}
export const safeAdminSelect = { id: true, name: true, email: true, active: true, createdAt: true, updatedAt: true } satisfies Prisma.AdminSelect;
type Identity = { ownerId: string; id: string };
type Tx = Prisma.TransactionClient;
export class AdminAccountService {
  constructor(private readonly db: PrismaClient, private readonly authorize: () => Promise<Identity>) {}
  private async checkActor(tx: Tx, actor: Identity) {
    const session = await tx.session.findFirst({ where: { id: actor.id, adminId: actor.ownerId, role: "ADMIN", expiresAt: { gt: new Date() }, admin: { active: true } }, select: { id: true } });
    if (!session) throw new AdminAccountError("Sua sessão não está mais ativa. Entre novamente.");
  }
  private async write<T>(work: (tx: Tx, actor: Identity) => Promise<T>) {
    const actor = await this.authorize();
    return this.db.$transaction(async tx => {
      // Mesma trava da emissão de sessões ADMIN. Serializa alterações sensíveis
      // e revalida a sessão depois da espera, inclusive em conexões concorrentes.
      await tx.$executeRawUnsafe('LOCK TABLE "Admin" IN SHARE ROW EXCLUSIVE MODE');
      await this.checkActor(tx, actor);
      return work(tx, actor);
    }, { timeout: 15000, maxWait: 15000 });
  }
  private async target(tx: Tx, id: string, version: string) {
    const value = await tx.admin.findUnique({ where: { id } });
    if (!value) throw new AdminAccountError("Administrador não encontrado.");
    if (value.updatedAt.toISOString() !== version) throw new AdminAccountError("Este cadastro foi alterado. Recarregue a página antes de salvar.");
    return value;
  }
  private async statusGuard(tx: Tx, actorId: string, target: { id: string; active: boolean }, active: boolean) {
    if (!active && target.active) {
      if (await tx.admin.count({ where: { active: true } }) <= 1) throw new AdminAccountError("Não é permitido desativar o último administrador ativo.");
      if (actorId === target.id) throw new AdminAccountError("Você não pode desativar a si mesmo.");
    }
  }
  private audit(tx: Tx, actorAdminId: string, targetAdminId: string, action: AdminAuditAction, metadata: Prisma.InputJsonObject = {}) {
    return tx.adminAuditEvent.create({ data: { actorAdminId, targetAdminId, action, metadata }, select: { id: true } });
  }
  async list(input: unknown) {
    const actor = await this.authorize(); await this.checkActor(this.db, actor);
    const p = accountListSchema.parse(input);
    const where: Prisma.AdminWhereInput = { ...(p.status ? { active: p.status === "active" } : {}), ...(p.q ? { OR: [{ name: { contains: p.q, mode: "insensitive" } }, { email: { contains: p.q, mode: "insensitive" } }] } : {}) };
    const total = await this.db.admin.count({ where });
    const pages = Math.max(1, Math.ceil(total / 15)), page = Math.min(p.page, pages);
    return { items: await this.db.admin.findMany({ where, select: safeAdminSelect, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (page - 1) * 15, take: 15 }), total, pages, page };
  }
  async detail(rawId: unknown) {
    const actor = await this.authorize(); await this.checkActor(this.db, actor);
    const id = accountIdSchema.parse(rawId);
    const admin = await this.db.admin.findUnique({ where: { id }, select: safeAdminSelect });
    if (!admin) return null;
    const events = await this.db.adminAuditEvent.findMany({ where: { targetAdminId: id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 30, select: { id: true, action: true, createdAt: true, metadata: true, actor: { select: { id: true, name: true } } } });
    return { ...admin, events };
  }
  async profile() { const actor = await this.authorize(); return this.detail(actor.ownerId); }
  async create(input: unknown) {
    return this.write(async (tx, actor) => {
      const { password, confirmPassword: _, ...data } = accountCreateSchema.parse(input); void _;
      const saved = await tx.admin.create({ data: { ...data, passwordHash: await hashPassword(password) }, select: safeAdminSelect });
      await this.audit(tx, actor.ownerId, saved.id, "CREATE", { active: data.active });
      return saved;
    });
  }
  async edit(rawId: unknown, input: unknown) {
    return this.write(async (tx, actor) => {
      const id = accountIdSchema.parse(rawId), data = accountEditSchema.parse(input);
      const before = await this.target(tx, id, data.version);
      if (id === actor.ownerId && before.email !== data.email) throw new AdminAccountError("O próprio e-mail não pode ser alterado por este fluxo.");
      await this.statusGuard(tx, actor.ownerId, before, data.active);
      const revoke = before.email !== data.email || before.active !== data.active;
      const saved = await tx.admin.update({ where: { id }, data: { name: data.name, email: data.email, active: data.active, ...(revoke ? { credentialVersion: { increment: 1 } } : {}) }, select: safeAdminSelect });
      if (revoke) await tx.session.deleteMany({ where: { adminId: id } });
      const fields = [before.name !== data.name ? "name" : null, before.email !== data.email ? "email" : null].filter((v): v is string => !!v);
      await this.audit(tx, actor.ownerId, id, "UPDATE", { fields, sessionsRevoked: revoke });
      if (before.active !== data.active) await this.audit(tx, actor.ownerId, id, data.active ? "ACTIVATE" : "DEACTIVATE");
      return saved;
    });
  }
  async setActive(rawId: unknown, input: unknown) {
    return this.write(async (tx, actor) => {
      const id = accountIdSchema.parse(rawId), data = accountStatusSchema.parse(input);
      const before = await this.target(tx, id, data.version);
      await this.statusGuard(tx, actor.ownerId, before, data.active);
      if (before.active === data.active) return;
      await tx.admin.update({ where: { id }, data: { active: data.active, credentialVersion: { increment: 1 } } });
      await tx.session.deleteMany({ where: { adminId: id } });
      await this.audit(tx, actor.ownerId, id, data.active ? "ACTIVATE" : "DEACTIVATE");
    });
  }
  async resetPassword(rawId: unknown, input: unknown) {
    return this.write(async (tx, actor) => {
      const id = accountIdSchema.parse(rawId), data = accountResetSchema.parse(input);
      if (id === actor.ownerId) throw new AdminAccountError("Use Alterar senha e informe sua senha atual.");
      await this.target(tx, id, data.version);
      await tx.admin.update({ where: { id }, data: { passwordHash: await hashPassword(data.password), credentialVersion: { increment: 1 } } });
      await tx.session.deleteMany({ where: { adminId: id } });
      await this.audit(tx, actor.ownerId, id, "RESET_PASSWORD", { sessionsRevoked: true });
    });
  }
  async updateProfile(input: unknown) {
    return this.write(async (tx, actor) => {
      const data = ownProfileSchema.parse(input);
      await this.target(tx, actor.ownerId, data.version);
      const saved = await tx.admin.update({ where: { id: actor.ownerId }, data: { name: data.name }, select: safeAdminSelect });
      await this.audit(tx, actor.ownerId, actor.ownerId, "UPDATE", { fields: ["name"], scope: "profile" });
      return saved;
    });
  }
  async changeOwnPassword(input: unknown) {
    return this.write(async (tx, actor) => {
      const data = ownPasswordSchema.parse(input);
      const current = await tx.admin.findUniqueOrThrow({ where: { id: actor.ownerId }, select: { passwordHash: true } });
      if (!await verifyPassword(data.currentPassword, current.passwordHash)) throw new AdminAccountError("Senha atual incorreta.");
      if (await verifyPassword(data.password, current.passwordHash)) throw new AdminAccountError("A nova senha deve ser diferente da senha atual.");
      await tx.admin.update({ where: { id: actor.ownerId }, data: { passwordHash: await hashPassword(data.password), credentialVersion: { increment: 1 } } });
      await tx.session.deleteMany({ where: { adminId: actor.ownerId } });
      await this.audit(tx, actor.ownerId, actor.ownerId, "CHANGE_PASSWORD", { sessionsRevoked: true });
    });
  }
}
export function adminAccountErrorMessage(error: unknown) {
  if (error instanceof AdminAccountError) return error.message;
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Confira os dados informados.";
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "Não foi possível salvar. Verifique se o e-mail já está em uso.";
  return "Não foi possível concluir a operação. Tente novamente.";
}
