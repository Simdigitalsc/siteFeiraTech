import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { SessionRole } from "@prisma/client";
import { db } from "@/lib/db";
import { issueAdminSession } from "@/lib/auth-credentials";

const names = { ADMIN: "ft_admin", COLLABORATOR: "ft_collaborator" } as const;
const duration = 60 * 60 * 8;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export async function createSession(role: SessionRole, ownerId: string, credentialVersion?: number) {
  const jar = await cookies();
  const previous = jar.get(names[role])?.value;
  const token = randomBytes(32).toString("hex");
  if (role === "ADMIN") {
    if (credentialVersion === undefined) throw new Error("Credenciais administrativas ausentes.");
    await issueAdminSession(db, { ownerId, credentialVersion, tokenHash: digest(token), previousTokenHash: previous ? digest(previous) : undefined, expiresAt: new Date(Date.now() + duration * 1000) });
  } else await db.$transaction(async (tx) => {
    if (previous) await tx.session.deleteMany({ where: { tokenHash: digest(previous), role } });
    await tx.session.create({ data: {
      tokenHash: digest(token), role,
      collaboratorId: ownerId,
      expiresAt: new Date(Date.now() + duration * 1000),
    } });
  });
  jar.set(names[role], token, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: duration,
    secure: process.env.SESSION_COOKIE_SECURE !== undefined
      ? process.env.SESSION_COOKIE_SECURE === "true"
      : process.env.NODE_ENV === "production",
  });
}

export async function getSession(role: SessionRole) {
  const token = (await cookies()).get(names[role])?.value;
  return readSession(role, token);
}

export async function readSession(role: SessionRole, token: string | undefined) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: digest(token) }, include: { admin: true, collaborator: true },
  });
  if (!session || session.role !== role || session.expiresAt <= new Date()) return null;
  if (role === "ADMIN" ? !session.admin?.active : !session.collaborator?.active) return null;
  return { id: session.id, ownerId: role === "ADMIN" ? session.adminId! : session.collaboratorId!,
    name: role === "ADMIN" ? session.admin!.name : session.collaborator!.fullName };
}

export async function requireAdmin() {
  const session = await getSession("ADMIN");
  if (!session) redirect("/admin/login");
  return session;
}

export async function requireCollaborator(returnTo = "/carrinho") {
  const session = await getSession("COLLABORATOR");
  if (!session) redirect(`/entrar?next=${encodeURIComponent(returnTo)}`);
  return session;
}

export async function destroySession(role: SessionRole) {
  const jar = await cookies();
  const token = jar.get(names[role])?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: digest(token), role } });
  jar.delete(names[role]);
}

export async function consumeAuthAttempt(identity: string, operation: string) {
  const key = digest(`${operation}:${identity}`);
  // Upsert atômico: mantém o limite inclusive com múltiplos processos.
  const rows = await db.$queryRaw<{ attempts: number }[]>`
    INSERT INTO "AuthThrottle" ("key", "attempts", "expiresAt")
    VALUES (${key}, 1, NOW() + INTERVAL '15 minutes')
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN "AuthThrottle"."expiresAt" <= NOW() THEN 1 ELSE "AuthThrottle"."attempts" + 1 END,
      "expiresAt" = CASE WHEN "AuthThrottle"."expiresAt" <= NOW() THEN NOW() + INTERVAL '15 minutes' ELSE "AuthThrottle"."expiresAt" END
    RETURNING "attempts"`;
  return rows[0].attempts <= 8;
}
