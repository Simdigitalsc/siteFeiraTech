import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { categoryLabels, formatMoney, getProduct } from "@/lib/catalog";
import { formatEquipmentIdentifier } from "@/lib/equipment";

export const dynamic = "force-dynamic";
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();
  return <div className="container section-space"><Link href="/#equipamentos" className="back-link">← Voltar para equipamentos</Link><div className="detail-grid">
    <div className="detail-images">{product.images.length ? product.images.map((image) => <Image key={image.id} src={image.url} alt={image.alt} width={680} height={440} unoptimized />) : <Image src="/images/equipment.svg" alt={product.name} width={680} height={440} />}</div>
    <section><p className="eyebrow">{categoryLabels[product.category]}</p><h1>{product.name}</h1><p className="muted">{product.brand} · {product.model}</p><p>{product.description}</p><div className="price">{formatMoney(product.price)}</div><p>{product._count.units} unidades disponíveis</p><Link href="/carrinho" className="button">Acessar carrinho</Link><p className="field-help">O carrinho exige login de colaborador. A montagem da solicitação será disponibilizada em uma próxima etapa.</p>
      <h2>Especificações</h2><dl className="specifications">{Object.entries((product.specifications ?? {}) as Record<string, unknown>).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>)}</dl>
    </section></div><h2>Condição das unidades disponíveis</h2><p className="muted">Cada equipamento tem avaliação individual. Confira as condições antes de solicitar.</p><div className="units-grid">{product.units.map((unit) => <article key={unit.id} className="panel"><h3>{formatEquipmentIdentifier(unit)}</h3><dl className="unit-details"><dt>Conservação</dt><dd>{unit.condition}</dd><dt>Funcionamento</dt><dd>{unit.operatingCondition}</dd><dt>Acessórios</dt><dd>{unit.accessories}</dd><dt>Defeitos conhecidos</dt><dd>{unit.knownDefects}</dd></dl></article>)}</div>
  </div>;
}
