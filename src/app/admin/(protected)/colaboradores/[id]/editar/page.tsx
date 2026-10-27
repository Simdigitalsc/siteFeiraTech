import { notFound } from "next/navigation";
import { getAdminCollaborator } from "@/lib/admin";
import { CollaboratorForm } from "@/components/admin/forms";
export default async function EditCollaborator({ params }: { params: Promise<{ id: string }> }) {
  const person = await getAdminCollaborator((await params).id);
  if (!person) notFound();
  return <><h1>Editar colaborador</h1><p className="muted">A senha é alterada somente pela ação separada de redefinição.</p><CollaboratorForm initial={{ id: person.id, version: person.updatedAt.toISOString(), fullName: person.fullName, cpf: person.cpf, email: person.email, department: person.department, phone: person.phone, active: person.active }} /></>;
}
