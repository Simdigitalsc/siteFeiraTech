import Link from "next/link";
import { Package, Boxes, CheckCheck, Users, PackageX } from "lucide-react";
import { getAdminDashboard, getAdminProducts } from "@/lib/admin";
import { categoryLabels, formatMoney } from "@/lib/catalog";
export default async function Dashboard() {
  const [stats, products] = await Promise.all([getAdminDashboard(), getAdminProducts()]);
  return <><div className="section-heading"><div><h1>Dashboard</h1><p>Visão geral da Feira Tech</p></div><Link className="button" href="/admin/produtos/novo">+ Novo produto</Link></div><div className="stats-grid">{[[Package, "Produtos cadastrados", stats.products], [Boxes, "Unidades disponíveis", stats.available], [CheckCheck, "Unidades vendidas", stats.sold], [PackageX, "Produtos esgotados", stats.exhausted], [Users, "Colaboradores ativos", stats.collaborators]].map(([Icon, label, value], i) => { const StatIcon = Icon as typeof Package; return <article className="stat-card" key={i}><span className="category-icon"><StatIcon size={23} /></span><div><p>{label as string}</p><strong>{value as number}</strong></div></article>; })}</div>
    <section className="panel table-panel"><div className="table-title"><h2>Produtos recentes</h2><Link href="/admin/produtos">Ver todos</Link></div><div className="table-scroll"><table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Disponíveis</th><th>Status</th></tr></thead><tbody>{products.slice(0, 6).map((p) => <tr key={p.id}><td><strong>{p.name}</strong><small>{p.model}</small></td><td>{categoryLabels[p.category]}</td><td>{formatMoney(p.price)}</td><td>{p.available} un.</td><td><span className={`badge ${p.active ? "badge-green" : "badge-gray"}`}>{p.active ? "Ativo" : "Inativo"}</span></td></tr>)}</tbody></table></div>{!products.length && <p className="empty-table">Nenhum produto cadastrado.</p>}</section>
  </>;
}
