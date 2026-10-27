import { CollaboratorForm } from "@/components/admin/forms";
import { requireAdmin } from "@/lib/auth";
export default async function NewCollaborator() {
  await requireAdmin();
  return <><h1>Novo colaborador</h1><p className="muted">CPF e e-mail devem ser únicos. O acesso usa uma senha inicial protegida por hash.</p><CollaboratorForm /></>;
}
