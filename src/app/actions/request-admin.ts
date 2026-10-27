"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminRequests } from "@/lib/admin-requests-runtime";
import { db } from "@/lib/db";
export async function changeRequestStatus(_state: { error?: string; success?: string }, form: FormData): Promise<{ error?: string; success?: string }> {
  await requireAdmin();
  try {
    await adminRequests.changeStatus({ id: form.get("id"), status: form.get("status"), version: form.get("version") });
  } catch (error) {
    return { error: error instanceof Error && error.message.startsWith("A solicitação foi") ? error.message : "Não foi possível atualizar o status. Confira os dados e tente novamente." };
  }
  revalidatePath("/", "layout");
  return { success: "Status atualizado. Nenhuma unidade foi reservada ou vendida." };
}
export async function saveItWhatsapp(_state: { error?: string; success?: string }, form: FormData): Promise<{ error?: string; success?: string }> {
  await requireAdmin();
  const value = z.string().trim().max(25).safeParse(form.get("itWhatsapp"));
  if (!value.success) return { error: "Informe um telefone válido com código do país e DDD." };
  const phone = value.data.replace(/\D/g, "");
  if (value.data && (!/^[+\d\s().-]+$/.test(value.data) || !/^[1-9]\d{9,14}$/.test(phone))) return { error: "Informe código do país, DDD e número. Exemplo de formato: 55 + DDD + número." };
  try { await db.settings.update({ where: { id: "fair" }, data: { itWhatsapp: phone || null } }); }
  catch { return { error: "Não foi possível salvar. Verifique o banco e tente novamente." }; }
  revalidatePath("/", "layout");
  return { success: "WhatsApp da TI atualizado." };
}
