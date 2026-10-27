"use server";

import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { consumeAuthAttempt, createSession, destroySession } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { loginSchema, registrationSchema, safeReturnTo } from "@/lib/validation";

export type AuthState = { error?: string };

// Comparação com um hash válido também para identidades inexistentes.
const dummyHash = hashPassword("dummy-identity-unavailable");

async function login(formData: FormData, role: "ADMIN" | "COLLABORATOR"): Promise<AuthState> {
  const result = loginSchema.safeParse(Object.fromEntries(formData));
  if (!result.success) return { error: "Informe e-mail e senha válidos." };
  const { email, password } = result.data;
  let ownerId: string;
  try {
    if (!await consumeAuthAttempt(email, `login:${role}`)) return { error: "Muitas tentativas. Aguarde 15 minutos." };
    const user = role === "ADMIN" ? await db.admin.findUnique({ where: { email } }) : await db.collaborator.findUnique({ where: { email } });
    const valid = await verifyPassword(password, user?.passwordHash ?? await dummyHash);
    if (!user || !user.active || !valid) return { error: "E-mail ou senha inválidos, ou acesso inativo." };
    ownerId = user.id;
    await createSession(role, ownerId);
  } catch {
    return { error: "Não foi possível entrar. Verifique se o banco de dados está disponível." };
  }
  redirect(role === "ADMIN" ? "/admin" : safeReturnTo(formData.get("next")));
}

export async function loginAdmin(_state: AuthState, formData: FormData) { return login(formData, "ADMIN"); }
export async function loginCollaborator(_state: AuthState, formData: FormData) { return login(formData, "COLLABORATOR"); }

export async function registerCollaborator(_state: AuthState, formData: FormData): Promise<AuthState> {
  const result = registrationSchema.safeParse(Object.fromEntries(formData));
  if (!result.success) return { error: result.error.issues[0].message };
  const { password, ...data } = result.data;
  try {
    if (!await consumeAuthAttempt(data.email, "register")) return { error: "Muitas tentativas. Aguarde 15 minutos." };
    const user = await db.collaborator.create({ data: { ...data, passwordHash: await hashPassword(password) } });
    await createSession("COLLABORATOR", user.id);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "Não foi possível cadastrar com os dados informados. Verifique CPF e e-mail ou entre com sua conta." };
    }
    return { error: "Não foi possível concluir. Verifique se o banco de dados está disponível." };
  }
  redirect(safeReturnTo(formData.get("next")));
}

export async function logoutAdmin() { await destroySession("ADMIN"); redirect("/admin/login"); }
export async function logoutCollaborator() { await destroySession("COLLABORATOR"); redirect("/"); }
