"use server";

import { revalidatePath } from "next/cache";
import { requireCollaborator } from "@/lib/auth";
import { purchaseService } from "@/lib/purchase-runtime";
import { purchaseErrorMessage } from "@/lib/purchase-service";
import { safeReturnTo } from "@/lib/validation";

export type PurchaseState = { error?: string; success?: string };
const text = (form: FormData, name: string) => form.get(name)?.toString() ?? "";
const refresh = () => revalidatePath("/", "layout");

export async function addToCart(_state: PurchaseState, form: FormData): Promise<PurchaseState> {
  await requireCollaborator(safeReturnTo(form.get("next")));
  try {
    const result = await purchaseService.changeItem({ productId: text(form, "productId"), quantity: Number(form.get("quantity")) }, "add");
    refresh(); return { success: result.message };
  } catch (error) { return { error: purchaseErrorMessage(error) }; }
}
export async function changeCart(_state: PurchaseState, form: FormData): Promise<PurchaseState> {
  await requireCollaborator();
  try {
    const operation = text(form, "operation");
    if (operation === "quantity") await purchaseService.changeItem({ productId: text(form, "productId"), quantity: Number(form.get("quantity")) }, "set");
    else if (operation === "remove") await purchaseService.removeItem(text(form, "productId"));
    else if (operation === "clear") await purchaseService.clearCart();
    else return { error: "Operação inválida." };
    refresh(); return { success: "Carrinho atualizado." };
  } catch (error) { return { error: purchaseErrorMessage(error) }; }
}
export async function submitRequest(form: FormData): Promise<{ error?: string; id?: string; whatsapp?: string | null }> {
  await requireCollaborator("/carrinho/conferir");
  let request;
  try {
    request = await purchaseService.submit({ checkoutToken: text(form, "checkoutToken") });
  } catch (error) { return { error: purchaseErrorMessage(error) }; }
  // Uma falha ao montar o link depois do COMMIT não transforma uma solicitação salva em falha.
  let whatsapp: string | null = null;
  try { whatsapp = (await purchaseService.requestDetail(request.id))?.whatsapp ?? null; } catch { /* O link pode ser aberto novamente pelo histórico. */ }
  refresh();
  return { id: request.id, whatsapp };
}
