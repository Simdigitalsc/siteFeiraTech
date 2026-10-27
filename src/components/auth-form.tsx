"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAdmin, loginCollaborator, registerCollaborator } from "@/app/actions/auth";

export function AuthForm({ mode, returnTo = "/carrinho" }: { mode: "admin" | "login" | "register"; returnTo?: string }) {
  const action = mode === "admin" ? loginAdmin : mode === "register" ? registerCollaborator : loginCollaborator;
  const [state, formAction, pending] = useActionState(action, {});
  return <form action={formAction} className="form-stack">
    <input type="hidden" name="next" value={returnTo} />
    {mode === "register" && <>
      <label>Nome completo<input name="fullName" autoComplete="name" required minLength={5} maxLength={150} /></label>
      <div className="form-grid"><label>CPF<input name="cpf" inputMode="numeric" required maxLength={18} placeholder="000.000.000-00" /></label>
      <label>Setor<input name="department" required minLength={2} maxLength={100} /></label></div>
      <label>Telefone / WhatsApp<input name="phone" type="tel" autoComplete="tel" required maxLength={22} /></label>
    </>}
    <label>E-mail<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="seu.email@empresa.com.br" /></label>
    <label>Senha<input name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} required minLength={mode === "register" ? 12 : 1} maxLength={128} /></label>
    {mode === "register" && <label>Confirmação da senha<input name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label>}
    {mode === "register" && <p className="field-help">Use pelo menos 12 caracteres.</p>}
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
    <button className="button" disabled={pending}>{pending ? "Aguarde…" : mode === "register" ? "Criar minha conta" : "Entrar"}</button>
    {mode !== "admin" && <p className="auth-switch">{mode === "register" ? "Já tem uma conta?" : "Primeiro acesso?"} <Link href={`${mode === "register" ? "/entrar" : "/cadastro"}?next=${encodeURIComponent(returnTo)}`}>{mode === "register" ? "Entrar" : "Faça seu cadastro"}</Link></p>}
  </form>;
}
