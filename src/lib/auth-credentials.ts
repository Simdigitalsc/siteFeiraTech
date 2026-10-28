import type { PrismaClient, SessionRole } from "@prisma/client";
import { hashPassword, verifyPassword } from "./password";

const dummyHash = hashPassword("dummy-identity-unavailable");

export async function authenticateCredentials(db: PrismaClient, role: SessionRole, email: string, password: string) {
  const user = role === "ADMIN"
    ? await db.admin.findUnique({ where: { email } })
    : await db.collaborator.findUnique({ where: { email } });
  const valid = await verifyPassword(password, user?.passwordHash ?? await dummyHash);
  return user?.active && valid ? { id: user.id, credentialVersion: "credentialVersion" in user ? user.credentialVersion : undefined } : null;
}

// Uma senha verificada antes de uma redefinição não pode abrir sessão depois dela.
export async function issueAdminSession(db: PrismaClient, input: { ownerId: string; credentialVersion: number; tokenHash: string; previousTokenHash?: string; expiresAt: Date }) {
  return db.$transaction(async tx => {
    await tx.$executeRawUnsafe('LOCK TABLE "Admin" IN SHARE ROW EXCLUSIVE MODE');
    const admin = await tx.admin.findUnique({ where: { id: input.ownerId }, select: { active: true, credentialVersion: true } });
    if (!admin?.active || admin.credentialVersion !== input.credentialVersion) throw new Error("Credenciais administrativas expiradas.");
    if (input.previousTokenHash) await tx.session.deleteMany({ where: { role: "ADMIN", tokenHash: input.previousTokenHash } });
    return tx.session.create({ data: { adminId: input.ownerId, role: "ADMIN", tokenHash: input.tokenHash, expiresAt: input.expiresAt }, select: { id: true } });
  }, { timeout: 15000, maxWait: 15000 });
}
