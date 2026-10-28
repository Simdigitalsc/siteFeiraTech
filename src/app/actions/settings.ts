"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { SettingsService, settingsErrorMessage } from "@/lib/settings-service";

export type SettingsState = { error?: string };
const service = new SettingsService(db, requireAdmin);
const text = (form: FormData, key: string) => { const value = form.get(key); return typeof value === "string" ? value : ""; };
export async function saveSettings(_previous: SettingsState, form: FormData): Promise<SettingsState> {
  await requireAdmin();
  try {
    await service.save({ companyName: text(form, "companyName"), companyDocument: text(form, "companyDocument"), companyCity: text(form, "companyCity"), companyState: text(form, "companyState"), welcomeMessage: text(form, "welcomeMessage"), paymentInstructions: text(form, "paymentInstructions"), pickupInstructions: text(form, "pickupInstructions"), itWhatsapp: text(form, "itWhatsapp"), active: form.get("active") === "on", version: text(form, "version") });
  } catch (error) { return { error: settingsErrorMessage(error) }; }
  revalidatePath("/", "layout");
  redirect("/admin/configuracoes?saved=1");
}
