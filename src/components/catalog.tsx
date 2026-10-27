"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { AddToCart } from "./purchase-controls";
import { filterCatalog, stockLabel } from "@/lib/request-utils";

export type CatalogItem = {
  id: string; name: string; category: string; brand: string; model: string;
  price: string; stock: number; image: string | null; imageAlt: string;
};
const labels: Record<string, string> = { MONITOR: "Monitores", DESKTOP: "Desktops", CELLPHONE: "Celulares" };
export function Catalog({ products, unavailable }: { products: CatalogItem[]; unavailable: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [availability, setAvailability] = useState("");
  const [order, setOrder] = useState("");
  const filtered = filterCatalog(products, { query, category, availability, order });
  return <section id="equipamentos" className="catalog-section section-space"><div className="container">
    <p className="eyebrow">VITRINE FEIRA TECH</p>
    <div className="section-heading"><h2>Equipamentos disponíveis</h2><p aria-live="polite">{filtered.length} oportunidades encontradas</p></div>
    <div className="filters public-filters"><label className="search-field"><Search size={18} /><span className="sr-only">Buscar por nome, marca ou modelo</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Busque por nome, marca ou modelo…" /></label>
      <label><span className="sr-only">Categoria</span><select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Todas as categorias</option>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label><span className="sr-only">Disponibilidade</span><select value={availability} onChange={(e) => setAvailability(e.target.value)}><option value="">Todas as disponibilidades</option><option value="available">Disponível</option><option value="sold-out">Esgotado</option></select></label>
      <label><span className="sr-only">Ordenar por preço</span><select value={order} onChange={(e) => setOrder(e.target.value)}><option value="">Ordenação padrão</option><option value="low">Menor preço</option><option value="high">Maior preço</option></select></label>
    </div>
    {unavailable ? <div className="notice" role="status"><strong>Catálogo temporariamente indisponível.</strong><p>Não foi possível consultar os equipamentos. Tente novamente em instantes.</p></div> : filtered.length === 0 ? <div className="empty-panel"><Search size={28} /><h3>Nenhum equipamento encontrado</h3><p>{products.length ? "Experimente outra busca ou categoria." : "Os equipamentos aparecerão aqui quando forem cadastrados."}</p></div> : <div className="product-grid">{filtered.map((product) => <article className="product-card" key={product.id}>
      <div className="product-photo"><Image src={product.image ?? "/images/equipment.svg"} alt={product.imageAlt} fill unoptimized sizes="(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 25vw" /><span className={`badge ${product.stock === 0 ? "badge-gray" : product.stock <= 2 ? "badge-yellow" : "badge-green"}`}>{stockLabel(product.stock)}</span></div>
      <div className="product-body"><p className="eyebrow">{labels[product.category]}</p><h3>{product.name}</h3><p className="product-model">{product.brand} {product.model}</p>
        <span className="condition-tag">{product.stock} {product.stock === 1 ? "unidade disponível" : "unidades disponíveis"}</span>
        <div className="price">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(product.price))}<small> à vista</small></div>
        <Link href={`/produtos/${product.id}`} className="button button-soft">Ver detalhes<ArrowRight size={16} /></Link><AddToCart productId={product.id} stock={product.stock} />
      </div>
    </article>)}</div>}
  </div></section>;
}
