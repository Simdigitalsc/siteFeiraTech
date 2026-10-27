import { ProductForm } from "@/components/admin/forms";
import { requireAdmin } from "@/lib/auth";
export default async function NewProductPage() {
  await requireAdmin();
  return <><h1>Novo produto</h1><p className="muted">Cadastre o modelo comercial. O estoque será formado pelas unidades físicas.</p><ProductForm /></>;
}
