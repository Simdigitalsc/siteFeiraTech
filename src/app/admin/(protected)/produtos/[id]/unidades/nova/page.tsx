import { notFound } from "next/navigation";
import { getAdminProduct } from "@/lib/admin";
import { UnitForm } from "@/components/admin/forms";
export default async function NewUnit({ params }: { params: Promise<{ id: string }> }) {
  const product = await getAdminProduct((await params).id);
  if (!product) notFound();
  return <><h1>Nova unidade física</h1><p className="muted">{product.name}</p><UnitForm productId={product.id} /></>;
}
