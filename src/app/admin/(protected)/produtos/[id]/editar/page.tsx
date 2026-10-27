import { notFound } from "next/navigation";
import { ProductForm } from "@/components/admin/forms";
import { getAdminProduct } from "@/lib/admin";
export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const product = await getAdminProduct((await params).id);
  if (!product) notFound();
  return <><h1>Editar produto</h1><p className="muted">{product.name}</p><ProductForm initial={{ id: product.id, version: product.updatedAt.toISOString(), name: product.name, category: product.category, brand: product.brand, model: product.model, price: product.price.toFixed(2), active: product.active, published: product.published, description: product.description, specifications: JSON.stringify(product.specifications, null, 2), images: product.images.map(({ id, url, alt }) => ({ id, url, alt })) }} /></>;
}
