import { notFound } from "next/navigation";
import Link from "next/link";
import { getAdminCollaborator } from "@/lib/admin";
import { RecordAction } from "@/components/admin/forms";
import { SavedNotice } from "@/components/admin/list-controls";
import { formatMoney } from "@/lib/catalog";
import { PurchaseHistory } from "@/components/purchase-history";
import { requestCode, requestStatuses } from "@/lib/request-utils";
export default async function CollaboratorHistory({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const collaborator = await getAdminCollaborator((await params).id);
  if (!collaborator) notFound();
  const requestLabels = requestStatuses;
  return <><Link href="/admin/colaboradores" className="back-link">← Colaboradores</Link><div className="section-heading"><h1>{collaborator.fullName}</h1><div className="row-actions"><Link className="button" href={`/admin/colaboradores/${collaborator.id}/editar`}>Editar</Link><Link className="button button-soft" href={`/admin/colaboradores/${collaborator.id}/senha`}>Redefinir senha</Link></div></div><SavedNotice saved={(await searchParams).saved} /><section className="panel"><dl className="specifications">{[["CPF", collaborator.cpf], ["E-mail", collaborator.email], ["Setor", collaborator.department], ["Telefone", collaborator.phone], ["Status", collaborator.active ? "Ativo" : "Inativo"]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl><RecordAction id={collaborator.id} kind="collaborator" operation="active" active={!collaborator.active} label={collaborator.active ? "Desativar acesso" : "Ativar acesso"} /></section>
    <section id="historico"><h2>Histórico de solicitações</h2>{!collaborator.requests.length && <p className="panel muted">Nenhuma solicitação registrada.</p>}{collaborator.requests.map((request) => <article className="panel" key={request.id}><h3>{requestCode(request.number)} · {requestLabels[request.status]}</h3><p className="muted">{request.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p><ul>{request.items.map((item) => <li key={item.id}>{item.quantity} × {item.product.name} · {formatMoney(item.unitPriceSnapshot)} por unidade</li>)}</ul></article>)}</section>
    <PurchaseHistory sales={collaborator.sales} admin /></>;
}
