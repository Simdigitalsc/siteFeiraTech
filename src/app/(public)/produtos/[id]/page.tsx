import Link from "next/link";
import { notFound } from "next/navigation";
import { categoryLabels, formatMoney, getProduct } from "@/lib/catalog";
import { stockLabel } from "@/lib/request-utils";
import { AddToCart } from "@/components/purchase-controls";
import { ProductGallery } from "@/components/product-gallery";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const product = await getProduct((await params).id);
  if (!product) notFound();
  const stock = product._count.units;
  const specs = product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications) ? Object.entries(product.specifications) : [];
  return <div className="container section-space"><Link href="/#equipamentos" className="back-link">← Voltar para equipamentos</Link><div className="detail-grid">
    <ProductGallery images={product.images.map(({ url, alt }) => ({ url, alt }))} name={product.name} />
    <section><p className="eyebrow">{categoryLabels[product.category]}</p><h1>{product.name}</h1><p className="muted">{product.brand} · {product.model}</p><span className={`badge ${!stock ? "badge-gray" : stock <= 2 ? "badge-yellow" : "badge-green"}`}>{stockLabel(stock)}</span><div className="price">{formatMoney(product.price)}</div><p>{stock} {stock === 1 ? "unidade disponível" : "unidades disponíveis"}</p><p>{product.description}</p><AddToCart productId={product.id} stock={stock} detail />
      <h2>Especificações</h2>{specs.length ? <dl className="specifications">{specs.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>)}</dl> : <p className="muted">Consulte a TI para mais informações técnicas.</p>}
    </section></div><section className="panel used-equipment"><h2>Uma nova oportunidade para equipamentos usados</h2><p>Os equipamentos são usados e podem apresentar sinais de uso e particularidades por unidade. As condições específicas da unidade destinada à venda serão informadas pela TI antes da conclusão da compra.</p><p className="muted">A unidade física será definida pela TI. Adicionar ao carrinho ou enviar uma solicitação não reserva equipamentos.</p></section>
  </div>;
}
