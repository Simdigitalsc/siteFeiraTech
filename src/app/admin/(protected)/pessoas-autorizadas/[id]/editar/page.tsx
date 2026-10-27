import { notFound } from "next/navigation";
import { getAdminPerson } from "@/lib/admin";
import { PersonForm } from "@/components/admin/forms";
export default async function EditAuthorizedPerson({ params }: { params: Promise<{ id: string }> }) {
  const person = await getAdminPerson((await params).id);
  if (!person) notFound();
  return <><h1>Editar pessoa autorizada</h1><PersonForm initial={{ id: person.id, version: person.updatedAt.toISOString(), name: person.name, cpf: person.cpf, role: person.role, active: person.active }} /></>;
}
