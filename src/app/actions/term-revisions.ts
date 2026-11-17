"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { termRevisionService } from "@/lib/sale-runtime";
import { SaleError, saleErrorMessage } from "@/lib/sale-service";
import { normalizePayment } from "@/lib/installments";
export type TermRevisionFormState = { error?: string };
export async function reviseTerm(_state: TermRevisionFormState, form: FormData): Promise<TermRevisionFormState> {
  await requireAdmin(); let result;
  const text = (key: string) => typeof form.get(key) === "string" ? form.get(key)!.toString() : "";
  try {
    if (form.get("acknowledged") !== "on") throw new SaleError("Confirme a revisão e a emissão da nova versão do termo.");
    result = await termRevisionService.revise({ saleId: text("saleId"), operationId: text("operationId"), baseRevisionId: text("baseRevisionId"), representativeId: text("representativeId"), witnessId: text("witnessId"), reason: text("reason"), payment: form.get("keepPayment") === "on" ? null : normalizePayment({ totalValue: text("totalValue"), installmentBalance: text("installmentBalance"), installmentCount: Number(text("installmentCount")), installmentValue: text("installmentValue") || "0.00", firstInstallmentDate: text("firstInstallmentDate"), paymentMethod: text("paymentMethod") }) });
  } catch (error) { return { error: saleErrorMessage(error) }; }
  revalidatePath("/", "layout");
  redirect(`/admin/vendas/${result.saleId}?revised=${result.number}`);
}
