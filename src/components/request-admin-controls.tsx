"use client";
import { useActionState } from "react";
import { changeRequestStatus, saveItWhatsapp } from "@/app/actions/request-admin";
import { requestStatuses } from "@/lib/request-utils";

export function RequestStatusForm({ id, status, version, locked = false }: { id: string; status: string; version: string; locked?: boolean }) {
  const [state, action, pending] = useActionState(changeRequestStatus, {});
  if (locked) return <p className="notice">Esta solicitação possui vendas. Seu status de aprovação é preservado; a conclusão da conversão é acompanhada separadamente.</p>;
  return <form action={action} className="panel form-stack settings-panel"><input type="hidden" name="id" value={id} /><input type="hidden" name="version" value={version} /><label>Status da solicitação<select name="status" defaultValue={status}>{Object.entries(requestStatuses).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label><p className="field-help">Aprovar uma solicitação não conclui venda nem reserva equipamentos.</p><button className="button" disabled={pending}>{pending ? "Salvando…" : "Atualizar status"}</button>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}{state.success && <p className="notice notice-success" role="status">{state.success}</p>}</form>;
}
export function ItWhatsappForm({ phone }: { phone: string }) {
  const [state, action, pending] = useActionState(saveItWhatsapp, {});
  return <form className="panel form-stack settings-panel" action={action}><h2>WhatsApp da TI</h2><label>Número com código do país e DDD<input type="tel" name="itWhatsapp" defaultValue={phone} maxLength={25} /></label><p className="field-help">Será usado nos links para o WhatsApp após o registro das solicitações. Deixe vazio para desabilitar o link.</p><button className="button" disabled={pending}>{pending ? "Salvando…" : "Salvar WhatsApp"}</button>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}{state.success && <p className="notice notice-success" role="status">{state.success}</p>}</form>;
}
