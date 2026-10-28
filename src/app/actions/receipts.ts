"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { financeService } from "@/lib/finance-runtime";
import { FinanceError } from "@/lib/finance";
import { z } from "zod";
export type ReceiptState = { error?: string; success?: string };
export async function changeReceipt(_state: ReceiptState, form: FormData): Promise<ReceiptState> {
  await requireAdmin();
  try {
    const result = await financeService.changeReceipt({ id: form.get("id"), action: form.get("action"), version: form.get("version"), confirmed: form.get("confirmed") === "on", reason: form.get("reason")?.toString() ?? "" });
    revalidatePath(`/admin/vendas/${result.saleId}`); revalidatePath("/admin/dashboard-vendas"); revalidatePath("/admin/relatorios");
    return { success: form.get("action") === "PAY" ? "Recebimento registrado." : "Recebimento revertido. A parcela voltou a ficar pendente." };
  } catch(error) { return { error: error instanceof FinanceError ? error.message : error instanceof z.ZodError ? "Confirme a ação e confira os dados informados." : "Não foi possível alterar o recebimento. Recarregue e tente novamente." }; }
}
