import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminProduct, listAdminUnits } from "@/lib/admin";
import { categories, listParams } from "@/lib/admin-validation";
import { formatMoney } from "@/lib/catalog";
import { RecordAction } from "@/components/admin/forms";
import { SavedNotice } from "@/components/admin/list-controls";
export default async function ProductDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const id = (await params).id;
  const product = await getAdminProduct(id);
  if (!product) notFound();
  const units = await listAdminUnits(id, listParams({}));
  return <><Link className="back-link" href="/admin/produtos">← Produtos</Link><div className="section-heading"><h1>{product.name}</h1><div className="row-actions"><Link className="button" href={`/admin/produtos/${id}/editar`}>Editar produto</Link><Link className="button button-soft" href={`/admin/produtos/${id}/unidades`}>Gerenciar unidades</Link></div></div><SavedNotice saved={(await searchParams).saved} />
    <section className="panel"><div className="detail-grid"><div className="detail-images">{product.images.length ? product.images.map((image) => <div className="detail-image-frame" key={image.id}><Image src={image.url} alt={image.alt} fill sizes="(max-width: 800px) 100vw, 50vw" unoptimized /></div>) : <div className="detail-image-frame"><Image src="/images/equipment.svg" alt="Ilustração provisória" fill sizes="(max-width: 800px) 100vw, 50vw" /></div>}</div><div><p className="eyebrow">{categories[product.category]}</p><h2>{product.brand} {product.model}</h2><p>{product.description || "Sem descrição."}</p><p className="price">{formatMoney(product.price)}</p><p>{units.available} disponíveis · {product._count.units} unidades no total</p><p><span className={`badge ${product.active ? "badge-green" : "badge-gray"}`}>{product.active ? "Ativo" : "Inativo"}</span> {units.available === 0 && <span className="badge badge-gray">Esgotado</span>}</p><h3>Especificações</h3><dl className="specifications">{Object.entries(product.specifications as Record<string, unknown>).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>)}</dl></div></div><div className="row-actions"><RecordAction id={id} kind="product" operation="active" active={!product.active} label={product.active ? "Desativar" : "Ativar"} /><Link href="/admin/produtos">Voltar à listagem para exclusão segura</Link></div></section>
  </>;
}
