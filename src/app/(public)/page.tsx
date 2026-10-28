import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Check, Monitor, PcCase, Search, ShoppingCart, Smartphone } from "lucide-react";
import { Catalog } from "@/components/catalog";
import { categoryLabels, getCatalog } from "@/lib/catalog";
import { getPublicCompany } from "@/lib/settings";

export const dynamic = "force-dynamic";
export default async function HomePage() {
  const { products, unavailable } = await getCatalog();
  const { companyName } = await getPublicCompany();
  const icons = { MONITOR: Monitor, DESKTOP: PcCase, CELLPHONE: Smartphone };
  return <>
    <section className="hero"><div className="container hero-grid"><div>
      <p className="eyebrow">FEIRA INTERNA · OPORTUNIDADE CONSCIENTE</p>
      <h1>Tecnologia com uma<br /><span>nova oportunidade.</span></h1>
      <p className="hero-description">Encontre monitores, computadores e celulares com preços especiais na Feira Tech da {companyName}.</p>
      <Link href="#equipamentos" className="button">Explorar equipamentos<ArrowRight size={17} /></Link>
      <div className="hero-checks"><span><Check size={15} />Equipamentos avaliados</span><span><Check size={15} />Compra transparente</span></div>
    </div><div className="hero-art"><div className="hero-circle" /><Image src="/images/equipment.svg" alt="Monitor, computador e celular prontos para uma nova oportunidade" width={800} height={520} style={{width:"100%",height:"auto"}} priority /><div className="reuse-label"><span><Check size={23} /></span><div><strong>Reuso inteligente</strong><small>Bom para você e o planeta</small></div></div></div></div></section>
    <section className="section-space"><div className="container"><p className="eyebrow">ENCONTRE POR CATEGORIA</p><div className="section-heading"><h2>O que você procura?</h2><p>Equipamentos selecionados, revisados e prontos para uma nova jornada.</p></div>
      <div className="category-grid">{Object.entries(categoryLabels).map(([key, label]) => { const Icon = icons[key as keyof typeof icons]; return <Link href={`/categorias/${key.toLowerCase()}`} className="category-card" key={key}><span className={`category-icon category-${key.toLowerCase()}`}><Icon size={25} /></span><div><h3>{label}</h3><small>{unavailable ? "Consulte o catálogo" : `${products.filter((p) => p.category === key && p._count.units > 0).length} modelos disponíveis`}</small></div><ArrowRight size={17} /></Link>; })}</div>
    </div></section>
    <Catalog unavailable={unavailable} products={products.map((p) => ({ id: p.id, name: p.name, category: p.category, brand: p.brand, model: p.model, price: p.price.toString(), stock: p._count.units, image: p.images[0]?.url ?? null, imageAlt: p.images[0]?.alt ?? p.name }))} />
    <section id="como-funciona" className="how-it-works section-space container"><p className="eyebrow">SIMPLES E TRANSPARENTE</p><h2>Como funciona</h2><p>Da escolha à retirada em apenas três passos.</p><div className="steps">{[[Search, "Escolha seus equipamentos", "Explore o catálogo e confira todos os detalhes."], [ShoppingCart, "Monte seu pedido", "Entre com sua conta para acessar o carrinho."], [Smartphone, "Fale com a TI", "Disponibilidade, pagamento e retirada serão confirmados pela equipe."]].map(([Icon, title, description], i) => { const StepIcon = Icon as typeof Search; return <div key={i}><div className="step-icon"><StepIcon size={23} /><b>0{i + 1}</b></div><h3>{title as string}</h3><p>{description as string}</p></div>; })}</div><div className="notice"><Check size={19} /><span><strong>Importante:</strong> disponibilidade, pagamento e retirada serão confirmados pela equipe de TI.</span></div></section>
  </>;
}
