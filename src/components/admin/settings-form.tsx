"use client";
import { useActionState, useState } from "react";
import { saveSettings } from "@/app/actions/settings";
export type SettingsValues = {
  companyName: string; companyDocument: string; companyCity: string; companyState: string;
  welcomeMessage: string; paymentInstructions: string; pickupInstructions: string; itWhatsapp: string; active: boolean; version: string;
};
export function SettingsForm({ initial }: { initial: SettingsValues }) {
  const [state, action, pending] = useActionState(saveSettings, {});
  const [active, setActive] = useState(initial.active);
  return <form action={action} className="form-stack settings-form">
    <input type="hidden" name="version" value={initial.version} />
    <label>Nome da empresa *<input name="companyName" required minLength={2} maxLength={150} defaultValue={initial.companyName} /></label>
    <label>Documento da empresa<input name="companyDocument" placeholder="Opcional" maxLength={50} defaultValue={initial.companyDocument} /></label>
    <div className="form-grid"><label>Cidade *<input name="companyCity" required minLength={2} maxLength={100} defaultValue={initial.companyCity} /></label><label>Estado (UF) *<input name="companyState" required minLength={2} maxLength={2} autoCapitalize="characters" defaultValue={initial.companyState} /></label></div>
    <label>Mensagem de apresentação<textarea name="welcomeMessage" maxLength={5000} rows={3} defaultValue={initial.welcomeMessage} /></label>
    <label>Instruções de pagamento<textarea name="paymentInstructions" maxLength={10000} rows={3} defaultValue={initial.paymentInstructions} /></label>
    <label>Instruções de retirada<textarea name="pickupInstructions" maxLength={10000} rows={3} defaultValue={initial.pickupInstructions} /></label>
    <label>Número do WhatsApp da TI<input type="tel" name="itWhatsapp" maxLength={25} autoComplete="tel" defaultValue={initial.itWhatsapp} /></label>
    <p className="field-help">Informe código do país, DDD e número. Deixe vazio para desabilitar o link de WhatsApp.</p>
    <div className="setting-status"><div><strong>Feira ativa</strong><p>Quando inativa, o catálogo continua visível e novas solicitações ficam bloqueadas.</p></div><label className="checkbox-field fair-status-control"><input type="checkbox" role="switch" aria-label="Feira ativa" name="active" checked={active} onChange={event => setActive(event.target.checked)} /><span className={`badge ${active ? "badge-green" : "badge-gray"}`}>{active ? "Ativa" : "Inativa"}</span></label></div>
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
    <button className="button" disabled={pending}>{pending ? "Salvando configurações…" : "Salvar configurações"}</button>
  </form>;
}
