"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin, consumeAuthAttempt, destroySession } from "@/lib/auth";
import { adminAccounts } from "@/lib/admin-account-runtime";
import { adminAccountErrorMessage } from "@/lib/admin-account-service";

export type AccountState = { error?: string; success?: string };
const text = (form: FormData, key: string) => { const value = form.get(key); return typeof value === "string" ? value : ""; };
const passwords = (form: FormData) => ({ password: text(form, "password"), confirmPassword: text(form, "confirmPassword") });
export async function saveAdminAccount(_state: AccountState, form: FormData): Promise<AccountState> {
  await requireAdmin(); let saved;
  try {
    const id = text(form, "id");
    const data = { name: text(form, "name"), email: text(form, "email"), active: form.get("active") === "on" };
    saved = id ? await adminAccounts.edit(id, { ...data, version: text(form, "version") }) : await adminAccounts.create({ ...data, ...passwords(form) });
  } catch (error) { return { error: adminAccountErrorMessage(error) }; }
  revalidatePath("/admin", "layout");
  redirect(`/admin/administradores/${saved.id}?saved=1`);
}
export async function setAdminAccountActive(_state: AccountState, form: FormData): Promise<AccountState> {
  await requireAdmin();
  try {
    const value = text(form, "targetActive");
    if (value !== "true" && value !== "false") return { error: "Status inválido." };
    await adminAccounts.setActive(text(form, "id"), { active: value === "true", version: text(form, "version") });
  } catch (error) { return { error: adminAccountErrorMessage(error) }; }
  revalidatePath("/admin/administradores", "layout");
  return { success: "Status atualizado com sucesso." };
}
export async function resetAdminAccountPassword(_state: AccountState, form: FormData): Promise<AccountState> {
  await requireAdmin();
  try { await adminAccounts.resetPassword(text(form, "id"), { ...passwords(form), version: text(form, "version") }); }
  catch (error) { return { error: adminAccountErrorMessage(error) }; }
  revalidatePath("/admin/administradores", "layout");
  redirect(`/admin/administradores/${text(form, "id")}?reset=1`);
}
export async function saveAdminProfile(_state: AccountState, form: FormData): Promise<AccountState> {
  await requireAdmin();
  try { await adminAccounts.updateProfile({ name: text(form, "name"), version: text(form, "version") }); }
  catch (error) { return { error: adminAccountErrorMessage(error) }; }
  revalidatePath("/admin", "layout");
  return { success: "Perfil atualizado com sucesso." };
}
export async function changeAdminOwnPassword(_state: AccountState, form: FormData): Promise<AccountState> {
  const actor = await requireAdmin();
  if (!await consumeAuthAttempt(actor.ownerId, "admin:change-password")) return { error: "Muitas tentativas. Aguarde 15 minutos." };
  try { await adminAccounts.changeOwnPassword({ ...passwords(form), currentPassword: text(form, "currentPassword") }); }
  catch (error) { return { error: adminAccountErrorMessage(error) }; }
  await destroySession("ADMIN");
  redirect("/admin/login?passwordChanged=1");
}
