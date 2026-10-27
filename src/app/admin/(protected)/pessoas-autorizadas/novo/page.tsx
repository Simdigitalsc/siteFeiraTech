import { PersonForm } from "@/components/admin/forms";
import { requireAdmin } from "@/lib/auth";
export default async function NewAuthorizedPerson() {
  await requireAdmin();
  return <><h1>Nova pessoa autorizada</h1><PersonForm /></>;
}
