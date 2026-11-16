"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { saleService, orderSaleService } from "@/lib/sale-runtime";
import { SaleError, saleErrorMessage } from "@/lib/sale-service";
export type SaleFormState = { error?: string };
export async function prepareOrderSale(_state: SaleFormState, form: FormData): Promise<SaleFormState> {
  await requireAdmin(); let review;
  try { review = await orderSaleService.prepare(JSON.parse(form.get("payload")?.toString() ?? "null")); }
  catch (error) { return { error: saleErrorMessage(error) }; }
  redirect(`/admin/vendas/conferencia-pedido/${review.id}`);
}
export async function confirmOrderSale(_state: SaleFormState, form: FormData): Promise<SaleFormState> {
  await requireAdmin(); let sales;
  try {
    if (form.get("acknowledged") !== "on") throw new SaleError("Confirme a conferência do pedido e a baixa das unidades.");
    sales = await orderSaleService.confirm(form.get("conversionId"));
  } catch (error) { return { error: saleErrorMessage(error) }; }
  revalidatePath("/", "layout");
  redirect(`/admin/vendas/${sales[0].id}?created=1`);
}
export async function prepareSale(_state: SaleFormState, form: FormData): Promise<SaleFormState> {
  await requireAdmin(); let review;
  try { review = await saleService.prepare(JSON.parse(form.get("payload")?.toString() ?? "null")); }
  catch (error) { return { error: saleErrorMessage(error) }; }
  redirect(`/admin/vendas/conferencia/${review.id}`);
}
export async function confirmSale(_state: SaleFormState, form: FormData): Promise<SaleFormState> {
  await requireAdmin(); let sales;
  try {
    if (form.get("acknowledged") !== "on") throw new SaleError("Confirme a revisão dos dados e a baixa das unidades antes de continuar.");
    sales = await saleService.confirm(form.get("conversionId"));
  } catch (error) { return { error: saleErrorMessage(error) }; }
  revalidatePath("/", "layout");
  redirect(`/admin/vendas/${sales[0].id}?created=1`);
}
