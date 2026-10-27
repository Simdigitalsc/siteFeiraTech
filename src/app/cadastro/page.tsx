import { AuthLayout } from "@/components/auth-layout";
import { AuthForm } from "@/components/auth-form";
import { safeReturnTo } from "@/lib/validation";
export default async function RegistrationPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthLayout><h1>Faça parte da feira</h1><p className="muted">Cadastre seus dados para acessar o carrinho.</p><AuthForm mode="register" returnTo={safeReturnTo(next)} /></AuthLayout>;
}
