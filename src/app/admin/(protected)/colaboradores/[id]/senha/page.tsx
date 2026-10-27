import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminCollaborator } from "@/lib/admin";
import { PasswordResetForm } from "@/components/admin/forms";
export default async function ResetCollaboratorPassword({ params }: { params: Promise<{ id: string }> }) {
  const person = await getAdminCollaborator((await params).id);
  if (!person) notFound();
  return <><Link href={`/admin/colaboradores/${person.id}`} className="back-link">← Colaborador</Link><h1>Redefinir senha</h1><p className="muted">{person.fullName}</p><PasswordResetForm id={person.id} /></>;
}
