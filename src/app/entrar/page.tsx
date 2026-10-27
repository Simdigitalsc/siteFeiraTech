import { AuthLayout } from "@/components/auth-layout";
import { AuthForm } from "@/components/auth-form";
import { safeReturnTo } from "@/lib/validation";
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthLayout><h1>Bem-vindo de volta</h1><p className="muted">Entre ou faça seu cadastro para continuar.</p><AuthForm mode="login" returnTo={safeReturnTo(next)} /></AuthLayout>;
}
