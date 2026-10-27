import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminProduct, listAdminUnits } from "@/lib/admin";
import { listParams, unitStatuses } from "@/lib/admin-validation";
import { ListControls, Pagination, SavedNotice } from "@/components/admin/list-controls";
import { RecordAction } from "@/components/admin/forms";
export default async function UnitsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const id = (await params).id;
  const product = await getAdminProduct(id);
  if (!product) notFound();
  const query = await searchParams;
  const filters = listParams(query);
  const result = await listAdminUnits(id, filters);
  return <><Link className="back-link" href={`/admin/produtos/${id}`}>← {product.name}</Link><div className="section-heading"><div><h1>Unidades físicas</h1><p>{product.name} · {result.available} disponíveis</p></div><Link href={`/admin/produtos/${id}/unidades/nova`} className="button">+ Nova unidade</Link></div><SavedNotice saved={typeof query.saved === "string" ? query.saved : undefined} /><ListControls values={filters} units />
    <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Patrimônio</th><th>Série</th><th>Conservação</th><th>Funcionamento</th><th>Status</th><th>Ações</th></tr></thead><tbody>{result.items.map((unit) => <tr key={unit.id}><td>{unit.assetNumber ?? "—"}</td><td>{unit.serialNumber ?? "—"}</td><td className="wrap-cell">{unit.condition}</td><td className="wrap-cell">{unit.operatingCondition}</td><td>{unitStatuses[unit.status]}</td><td><div className="row-actions"><Link href={`/admin/produtos/${id}/unidades/${unit.id}`}>Ver</Link>{["AVAILABLE", "INACTIVE"].includes(unit.status) && <Link href={`/admin/produtos/${id}/unidades/${unit.id}/editar`}>Editar / Alterar status</Link>}<RecordAction kind="unit" operation="delete" id={unit.id} label="Excluir" /></div></td></tr>)}</tbody></table></div>{!result.items.length && <div className="empty-panel"><p>Nenhuma unidade cadastrada para estes filtros.</p><Link className="button" href={`/admin/produtos/${id}/unidades/nova`}>+ Nova unidade</Link></div>}</section><Pagination result={result} params={filters} />
  </>;
}
