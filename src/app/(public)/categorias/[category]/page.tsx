import { notFound } from "next/navigation";
import { Catalog } from "@/components/catalog";
import { categoryLabels, getCatalog } from "@/lib/catalog";

export const dynamic = "force-dynamic";
export default async function CategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const key = category.toUpperCase();
  if (!(key in categoryLabels)) notFound();
  const { products, unavailable } = await getCatalog();
  return <Catalog unavailable={unavailable} products={products.filter((p) => p.category === key).map((p) => ({ id: p.id, name: p.name, category: p.category, brand: p.brand, model: p.model, price: p.price.toString(), stock: p._count.units, image: p.images[0]?.url ?? null, imageAlt: p.images[0]?.alt ?? p.name }))} />;
}
