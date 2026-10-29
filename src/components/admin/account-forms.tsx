"use client";
import { useActionState } from "react";
import { saveAdminAccount, setAdminAccountActive, resetAdminAccountPassword, saveAdminProfile, changeAdminOwnPassword, type AccountState } from "@/app/actions/admin-accounts";
import { ADMIN_PASSWORD_MIN_LENGTH, ADMIN_PASSWORD_MAX_LENGTH, ADMIN_PASSWORD_HELP } from "@/lib/admin-password-policy";

type Account = { id: string; name: string; email: string; active: boolean; version: string };
function Feedback({ state }: { state: AccountState }) {
  return <>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}{state.success && <p className="notice notice-success" role="status">{state.success}</p>}</>;
}
function PasswordFields({ current = false, initial = false }: { current?: boolean; initial?: boolean }) {
  return <>{current && <label>Senha atual *<input type="password" name="currentPassword" autoComplete="current-password" required maxLength={128} /></label>}<label>{initial ? "Senha inicial" : "Nova senha"} *<input type="password" name="password" autoComplete="new-password" minLength={ADMIN_PASSWORD_MIN_LENGTH} maxLength={ADMIN_PASSWORD_MAX_LENGTH} required /></label><label>Confirmar {initial ? "senha" : "nova senha"} *<input type="password" name="confirmPassword" autoComplete="new-password" minLength={ADMIN_PASSWORD_MIN_LENGTH} maxLength={ADMIN_PASSWORD_MAX_LENGTH} required /></label><p className="field-help">{ADMIN_PASSWORD_HELP}</p></>;
}
export function AdminAccountForm({ initial, self = false }: { initial?: Account; self?: boolean }) {
  const [state, action, pending] = useActionState(saveAdminAccount, {});
  return <form action={action} className="panel form-stack account-form" onSubmit={e => { if (initial?.active && !(new FormData(e.currentTarget).get("active") === "on") && !window.confirm("Desativar este administrador e encerrar suas sessões?")) e.preventDefault(); }}>
    {initial && <><input type="hidden" name="id" value={initial.id} /><input type="hidden" name="version" value={initial.version} /></>}
    <label>Nome completo *<input name="name" autoComplete="name" required minLength={5} maxLength={150} defaultValue={initial?.name} /></label>
    <label>E-mail *<input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={initial?.email} readOnly={self} /></label>
    {!initial && <PasswordFields initial />}
    {self ? <><input type="hidden" name="active" value="on" /><p className="field-help">O próprio e-mail e status não podem ser alterados por este fluxo.</p></> : <label className="checkbox-field"><input type="checkbox" name="active" defaultChecked={initial?.active ?? true} />Administrador ativo</label>}
    <Feedback state={state} /><button className="button" disabled={pending}>{pending ? "Salvando…" : initial ? "Salvar alterações" : "Criar administrador"}</button>
  </form>;
}
export function AdminActiveButton({ account, self }: { account: Account; self: boolean }) {
  const [state, action, pending] = useActionState(setAdminAccountActive, {});
  if (self) return <span className="muted">Sua conta</span>;
  return <form action={action} onSubmit={e => { if (account.active && !window.confirm("Desativar este administrador? As sessões serão encerradas.")) e.preventDefault(); }}>
    <input type="hidden" name="id" value={account.id} /><input type="hidden" name="version" value={account.version} /><input type="hidden" name="targetActive" value={String(!account.active)} />
    <button className={`text-button ${account.active ? "danger-text" : ""}`} disabled={pending}>{pending ? "Aguarde…" : account.active ? "Desativar" : "Ativar"}</button><Feedback state={state} />
  </form>;
}
export function AdminResetForm({ account }: { account: Account }) {
  const [state, action, pending] = useActionState(resetAdminAccountPassword, {});
  return <form action={action} className="panel form-stack account-form" onSubmit={e => { if (!window.confirm("Redefinir a senha e encerrar todas as sessões deste administrador?")) e.preventDefault(); }}>
    <input type="hidden" name="id" value={account.id} /><input type="hidden" name="version" value={account.version} /><PasswordFields /><p className="field-help">Todas as sessões do administrador serão encerradas.</p><Feedback state={state} /><button className="button" disabled={pending}>{pending ? "Redefinindo…" : "Redefinir senha"}</button>
  </form>;
}
export function AdminProfileForm({ account }: { account: Account }) {
  const [state, action, pending] = useActionState(saveAdminProfile, {});
  return <form action={action} className="panel form-stack account-form"><input type="hidden" name="version" value={account.version} /><label>Nome completo *<input name="name" required minLength={5} maxLength={150} autoComplete="name" defaultValue={account.name} /></label><p><strong>E-mail:</strong> {account.email}</p><p><strong>Status:</strong> {account.active ? "Ativo" : "Inativo"}</p><p className="field-help">O e-mail não pode ser alterado no perfil.</p><Feedback state={state} /><button className="button" disabled={pending}>{pending ? "Salvando…" : "Salvar perfil"}</button></form>;
}
export function AdminOwnPasswordForm() {
  const [state, action, pending] = useActionState(changeAdminOwnPassword, {});
  return <form action={action} className="panel form-stack account-form"><PasswordFields current /><p className="notice">Após a alteração, todas as suas sessões serão encerradas. Entre novamente com a nova senha.</p><Feedback state={state} /><button className="button" disabled={pending}>{pending ? "Alterando…" : "Alterar senha"}</button></form>;
}
