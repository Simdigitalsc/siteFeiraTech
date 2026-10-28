import { AuthLayout } from "@/components/auth-layout";
import { AuthForm } from "@/components/auth-form";
export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ passwordChanged?: string }> }) {
  const changed = (await searchParams).passwordChanged === "1";
  return <AuthLayout admin><h1>Bem-vindo de volta</h1><p className="muted">Acesse o painel administrativo.</p>{changed && <p className="notice notice-success" role="status">Senha alterada com sucesso. Entre novamente com a nova senha.</p>}<AuthForm mode="admin" /><p className="auth-footnote">Acesso restrito à equipe responsável.</p></AuthLayout>;
}
