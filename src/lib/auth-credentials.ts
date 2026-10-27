import type { PrismaClient, SessionRole } from "@prisma/client";
import { hashPassword, verifyPassword } from "./password";

const dummyHash = hashPassword("dummy-identity-unavailable");

export async function authenticateCredentials(db: PrismaClient, role: SessionRole, email: string, password: string) {
  const user = role === "ADMIN"
    ? await db.admin.findUnique({ where: { email } })
    : await db.collaborator.findUnique({ where: { email } });
  const valid = await verifyPassword(password, user?.passwordHash ?? await dummyHash);
  return user?.active && valid ? { id: user.id } : null;
}
