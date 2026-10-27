import { getAdminSales } from "@/lib/admin";
import { formatMoney } from "@/lib/catalog";
export default async function SalesPage() {
  const sales = await getAdminSales();
  const statuses = { DRAFT: "Rascunho", COMPLETED: "Concluída", CANCELLED: "Cancelada" };
  return <><h1>Vendas</h1><p className="muted">Vínculo individual entre colaborador, unidade física e documentos.</p><div className="notice">Registro de venda e emissão de documentos serão implementados posteriormente. A estrutura de snapshots imutáveis já está preparada no banco.</div><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Colaborador</th><th>Equipamento</th><th>Patrimônio</th><th>Total</th><th>Status</th><th>Documentos</th></tr></thead><tbody>{sales.map((s) => <tr key={s.id}><td>{s.snapshot?.collaboratorName ?? s.collaborator.fullName}</td><td>{s.snapshot?.equipmentName ?? s.equipmentUnit.product.name}</td><td>{s.snapshot?.equipmentAssetNumber ?? s.equipmentUnit.assetNumber}</td><td>{formatMoney(s.snapshot?.totalValue ?? s.totalValue)}</td><td>{statuses[s.status]}</td><td>{s._count.documents}</td></tr>)}</tbody></table></div>{!sales.length && <p className="empty-table">Nenhuma venda registrada.</p>}</section></>;
}
