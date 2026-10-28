import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { adminAccounts } from "@/lib/admin-account-runtime";
import { requireAdmin } from "@/lib/auth";
import { AdminResetForm } from "@/components/admin/account-forms";
export default async function ResetAdministratorPassword({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdmin(), id = (await params).id;
  if (actor.ownerId === id) redirect("/admin/perfil/senha");
  const account = await adminAccounts.detail(id); if (!account) notFound();
  return <><Link className="back-link" href={`/admin/administradores/${id}`}>← Administrador</Link><h1>Redefinir senha</h1><p>{account.name} · {account.email}</p><AdminResetForm account={{ id, name: account.name, email: account.email, active: account.active, version: account.updatedAt.toISOString() }} /></>;
}
