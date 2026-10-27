"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { adminService } from "@/lib/admin-runtime";
import { AdminError, adminErrorMessage } from "@/lib/admin-service";

export type FormState = { error?: string; success?: string };
const text = (form: FormData, key: string) => form.get(key)?.toString() ?? "";
const active = (form: FormData) => form.get("active") === "on";
const record = (form: FormData) => text(form, "id") ? { id: text(form, "id"), version: text(form, "version") } : undefined;
function refresh() {
  revalidatePath("/", "layout");
}

export async function saveProductAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  let result;
  try {
    let manifest: unknown;
    try { manifest = JSON.parse(text(form, "imageManifest")); } catch { throw new AdminError("Seleção de imagens inválida."); }
    const files = form.getAll("files");
    if (!files.every((file): file is File => file instanceof File)) throw new AdminError("Arquivos de imagem inválidos.");
    result = await adminService.saveProduct({
      name: text(form, "name"), category: text(form, "category"), brand: text(form, "brand"), model: text(form, "model"),
      price: text(form, "price"), description: text(form, "description"), specifications: text(form, "specifications"), active: active(form), published: form.get("published") === "on",
    }, manifest, files, record(form));
  } catch (error) { return { error: adminErrorMessage(error) }; }
  refresh();
  redirect(`/admin/produtos/${result.id}?saved=1`);
}

export async function saveUnitAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    await adminService.saveUnit({ productId: text(form, "productId"), assetNumber: text(form, "assetNumber"), serialNumber: text(form, "serialNumber"),
      accessories: text(form, "accessories"), condition: text(form, "condition"), operatingCondition: text(form, "operatingCondition"),
      knownDefects: text(form, "knownDefects"), status: text(form, "status") }, record(form));
  } catch (error) { return { error: adminErrorMessage(error) }; }
  refresh();
  redirect(`/admin/produtos/${text(form, "productId")}/unidades?saved=1`);
}

export async function saveCollaboratorAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  let result;
  try {
    const existing = record(form);
    const data = { fullName: text(form, "fullName"), cpf: text(form, "cpf"), email: text(form, "email"), department: text(form, "department"), phone: text(form, "phone"), active: active(form) };
    result = await adminService.saveCollaborator(existing ? data : { ...data, password: text(form, "password") }, existing);
  } catch (error) { return { error: adminErrorMessage(error) }; }
  refresh();
  redirect(`/admin/colaboradores/${result.id}?saved=1`);
}

export async function savePersonAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    await adminService.savePerson({ name: text(form, "name"), cpf: text(form, "cpf"), role: text(form, "role"), active: active(form) }, record(form));
  } catch (error) { return { error: adminErrorMessage(error) }; }
  refresh();
  redirect("/admin/pessoas-autorizadas?saved=1");
}

export async function recordAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const kind = text(form, "kind");
  const operation = text(form, "operation");
  try {
    if (!["product", "collaborator", "person", "unit"].includes(kind)) throw new AdminError("Cadastro inválido.");
    if (operation === "delete") {
      if (kind === "product") await adminService.deleteProduct(text(form, "id"));
      else if (kind === "unit") await adminService.deleteUnit(text(form, "id"));
      else await adminService.deletePersonOrCollaborator(kind as "person" | "collaborator", text(form, "id"));
    } else if (operation === "active" && kind !== "unit") {
      const value = text(form, "targetActive");
      if (value !== "true" && value !== "false") throw new AdminError("Status inválido.");
      await adminService.setActive(kind as "product" | "collaborator" | "person", text(form, "id"), { active: value === "true" });
    } else throw new AdminError("Operação inválida.");
  } catch (error) { return { error: adminErrorMessage(error) }; }
  refresh();
  return { success: operation === "delete" ? "Cadastro excluído." : "Status atualizado." };
}

export async function resetPasswordAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  try { await adminService.resetPassword(text(form, "id"), { password: text(form, "password") }); }
  catch (error) { return { error: adminErrorMessage(error) }; }
  refresh();
  return { success: "Senha redefinida. Todas as sessões anteriores deste colaborador foram encerradas." };
}
