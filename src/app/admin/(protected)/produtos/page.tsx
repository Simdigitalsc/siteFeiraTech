import Image from "next/image";
import Link from "next/link";
import { listAdminProducts } from "@/lib/admin";
import { formatMoney } from "@/lib/catalog";
import { categories, listParams } from "@/lib/admin-validation";
import { ListControls, Pagination } from "@/components/admin/list-controls";
import { RecordAction } from "@/components/admin/forms";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = listParams(await searchParams);
  const result = await listAdminProducts(params);
  return <><div className="section-heading"><div><h1>Produtos</h1><p>Modelos comerciais e disponibilidade por unidade física.</p></div><Link className="button" href="/admin/produtos/novo">+ Novo produto</Link></div>
    <ListControls values={params} products />
    <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Foto</th><th>Nome</th><th>Categoria</th><th>Marca / Modelo</th><th>Preço</th><th>Disponíveis / Total</th><th>Status</th><th>Ações</th></tr></thead><tbody>{result.items.map((product) => <tr key={product.id}>
      <td><Image className="table-photo" src={product.images[0]?.url ?? "/images/equipment.svg"} alt={product.images[0]?.alt ?? product.name} width={64} height={48} unoptimized /></td>
      <td><Link href={`/admin/produtos/${product.id}`}>{product.name}</Link></td><td>{categories[product.category]}</td><td>{product.brand}<small>{product.model}</small></td><td>{formatMoney(product.price)}</td><td>{product.available} / {product._count.units}</td><td><span className={`badge ${product.active ? "badge-green" : "badge-gray"}`}>{product.active ? "Ativo" : "Inativo"}</span>{!product.available && <small>Esgotado</small>}</td>
      <td><div className="row-actions"><Link href={`/admin/produtos/${product.id}`}>Ver</Link><Link href={`/admin/produtos/${product.id}/editar`}>Editar</Link><Link href={`/admin/produtos/${product.id}/unidades`}>Gerenciar unidades</Link><RecordAction id={product.id} kind="product" operation="active" active={!product.active} label={product.active ? "Desativar" : "Ativar"} /><RecordAction id={product.id} kind="product" operation="delete" label="Excluir" /></div></td>
    </tr>)}</tbody></table></div>{!result.items.length && <div className="empty-panel"><p>Nenhum produto cadastrado para estes filtros.</p><Link className="button" href="/admin/produtos/novo">+ Novo produto</Link></div>}</section><Pagination result={result} params={params} />
  </>;
}
