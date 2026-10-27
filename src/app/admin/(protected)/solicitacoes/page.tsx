import Link from "next/link";
import { adminRequests } from "@/lib/admin-requests-runtime";
import { listParams } from "@/lib/admin-validation";
import { requestCode, requestStatuses } from "@/lib/request-utils";
import { formatMoney } from "@/lib/catalog";
import { Pagination } from "@/components/admin/list-controls";
export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const input = listParams(await searchParams);
  const result = await adminRequests.list(input);
  return <><h1>Solicitações</h1><p className="muted">Acompanhamento dos pedidos dos colaboradores, sem reserva de equipamentos.</p><form className="admin-filters"><label><span className="sr-only">Buscar solicitação</span><input name="q" defaultValue={input.q} placeholder="Número FT-… ou colaborador" maxLength={100} /></label><select name="status" aria-label="Status" defaultValue={input.status}><option value="">Todos os status</option>{Object.entries(requestStatuses).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select><button className="button button-soft">Filtrar</button></form><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Número</th><th>Colaborador</th><th>Data</th><th>Itens</th><th>Total</th><th>Status</th><th>Ações</th></tr></thead><tbody>{result.requests.map((request) => <tr key={request.id}><td>{requestCode(request.number)}</td><td>{request.collaborator}</td><td>{request.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td>{request.itemCount}</td><td>{formatMoney(request.total)}</td><td>{request.completedAt ? "Concluída em vendas" : requestStatuses[request.status]}</td><td><Link href={`/admin/solicitacoes/${request.id}`}>Ver detalhes →</Link></td></tr>)}</tbody></table></div>{!result.requests.length && <p className="empty-table">Nenhuma solicitação encontrada.</p>}</section><Pagination result={{ ...result, total: result.count }} params={input} /></>;
}
