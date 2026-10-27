import { getAdminSettings } from "@/lib/admin";
import { ItWhatsappForm } from "@/components/request-admin-controls";
export default async function SettingsPage() {
  const settings = await getAdminSettings();
  return <>
    <h1>Configurações</h1><p className="muted">Informações e funcionamento da feira.</p>
    <section className="panel settings-panel">
      <h2>Configurações da feira</h2><p className="muted">Dados gerais em consulta. O WhatsApp da TI pode ser atualizado abaixo.</p>
      <div className="form-stack">
        <label>Nome da feira<input readOnly value={settings?.fairName ?? ""} /></label>
        <label>Nome da empresa<input readOnly value={settings?.companyName ?? ""} /></label>
        <label>Documento da empresa<input readOnly value={settings?.companyDocument ?? "Não informado"} /></label>
        <div className="form-grid">
          <label>Cidade<input readOnly value={settings?.companyCity ?? ""} /></label>
          <label>Estado<input readOnly value={settings?.companyState ?? ""} /></label>
        </div>
        <label>Mensagem de apresentação<textarea readOnly value={settings?.welcomeMessage ?? ""} /></label>
        <label>Instruções de pagamento<textarea readOnly value={settings?.paymentInstructions ?? ""} /></label>
        <label>Instruções de retirada<textarea readOnly value={settings?.pickupInstructions ?? ""} /></label>
        <div className="setting-status"><div><strong>Feira ativa</strong><p>Disponibilidade para novos pedidos.</p></div><span className={`badge ${settings?.active ? "badge-green" : "badge-gray"}`}>{settings?.active ? "Ativa" : "Inativa"}</span></div>
      </div>
    </section>
    <ItWhatsappForm phone={settings?.itWhatsapp ?? ""} />
  </>;
}
