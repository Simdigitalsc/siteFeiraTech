import { getAdminSettings } from "@/lib/admin";
import { SettingsForm } from "@/components/admin/settings-form";
import { companyDefaults } from "@/lib/settings-defaults";
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const settings = await getAdminSettings();
  const saved = (await searchParams).saved === "1";
  return <>
    <h1>Configurações</h1><p className="muted">Informações e funcionamento da feira.</p>
    <section className="panel settings-panel">
      <h2>Configurações da feira</h2><p className="muted">Edite os dados gerais e salve as alterações abaixo.</p>
      {settings && <p><strong>Nome da feira:</strong> {settings.fairName}</p>}
      {saved && <p className="notice notice-success" role="status">Configurações atualizadas com sucesso.</p>}
      <SettingsForm key={settings?.updatedAt.toISOString() ?? "new"} initial={{ companyName: settings?.companyName ?? companyDefaults.companyName, companyDocument: settings?.companyDocument ?? "", companyCity: settings?.companyCity ?? companyDefaults.companyCity, companyState: settings?.companyState ?? companyDefaults.companyState, welcomeMessage: settings?.welcomeMessage ?? "", paymentInstructions: settings?.paymentInstructions ?? "", pickupInstructions: settings?.pickupInstructions ?? "", itWhatsapp: settings?.itWhatsapp ?? "", active: settings?.active ?? false, version: settings?.updatedAt.toISOString() ?? "" }} />
    </section>
  </>;
}
