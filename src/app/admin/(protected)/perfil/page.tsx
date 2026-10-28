import Link from "next/link";
import { notFound } from "next/navigation";
import { adminAccounts } from "@/lib/admin-account-runtime";
import { AdminProfileForm } from "@/components/admin/account-forms";
export default async function AdminProfile() {
  const account = await adminAccounts.profile(); if (!account) notFound();
  return <><div className="section-heading"><h1>Meu perfil</h1><Link className="button button-soft" href="/admin/perfil/senha">Alterar senha</Link></div><AdminProfileForm account={{ id: account.id, name: account.name, email: account.email, active: account.active, version: account.updatedAt.toISOString() }} /></>;
}
