import { AuthLayout } from "@/components/auth-layout";
import { AuthForm } from "@/components/auth-form";
export default function AdminLoginPage() {
  return <AuthLayout admin><h1>Bem-vindo de volta</h1><p className="muted">Acesse o painel administrativo.</p><AuthForm mode="admin" /><p className="auth-footnote">Acesso restrito à equipe responsável.</p></AuthLayout>;
}
