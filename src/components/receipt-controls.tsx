"use client";
import { useActionState } from "react";
import { changeReceipt } from "@/app/actions/receipts";
export function ReceiptControl({ id, version, reverse }: { id: string; version: string; reverse: boolean }) {
  const [state,action,pending] = useActionState(changeReceipt,{});
  const form = <form action={action} className="form-stack receipt-form"><input type="hidden" name="id" value={id}/><input type="hidden" name="version" value={version}/><input type="hidden" name="action" value={reverse?"REVERSE":"PAY"}/>{reverse && <label>Motivo da reversão *<input name="reason" minLength={5} maxLength={500} required disabled={pending}/></label>}<label className="checkbox-field"><input type="checkbox" name="confirmed" required disabled={pending}/>{reverse?"Confirmo a reversão deste recebimento.":"Confirmo que este valor foi efetivamente recebido."}</label><button className={`button ${reverse?"button-soft":""}`} disabled={pending}>{pending?"Registrando…":reverse?"Reverter recebimento":"Marcar como recebida"}</button>{state.error&&<p className="notice notice-error" role="alert">{state.error}</p>}{state.success&&<p className="notice notice-success" role="status">{state.success}</p>}</form>;
  return reverse ? <details><summary>Reverter recebimento, se necessário</summary>{form}</details> : form;
}
