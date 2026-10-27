import { getAdminProducts } from "@/lib/admin";
import { categoryLabels, formatMoney } from "@/lib/catalog";
export default async function ProductsPage() {
  const products = await getAdminProducts();
  return <><h1>Produtos</h1><p className="muted">Modelos comerciais e disponibilidade calculada por unidade física.</p><div className="notice">Base de consulta da Etapa 1. Cadastro, edição de produtos e gestão das unidades serão habilitados na próxima etapa.</div><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Unidades disponíveis</th><th>Status</th></tr></thead><tbody>{products.map((p) => <tr key={p.id}><td><strong>{p.name}</strong><small>{p.model}</small></td><td>{categoryLabels[p.category]}</td><td>{formatMoney(p.price)}</td><td>{p._count.units}</td><td>{p.active ? "Ativo" : "Inativo"}</td></tr>)}</tbody></table></div>{!products.length && <p className="empty-table">Nenhum produto cadastrado.</p>}</section></>;
}
