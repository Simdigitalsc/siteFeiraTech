"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminRequests } from "@/lib/admin-requests-runtime";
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
