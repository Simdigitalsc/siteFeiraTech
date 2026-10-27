import Link from "next/link";
import { notFound } from "next/navigation";
import { adminRequests } from "@/lib/admin-requests-runtime";
import { requestCode, requestDisclaimer, requestStatuses } from "@/lib/request-utils";
import { formatMoney } from "@/lib/catalog";
import { RequestStatusForm } from "@/components/request-admin-controls";
export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const request = await adminRequests.detail((await params).id);
  if (!request) notFound();
  return <><Link href="/admin/solicitacoes" className="back-link">← Solicitações</Link><h1>{requestCode(request.number)}</h1><p className="muted">{requestStatuses[request.status]} · {request.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p><section className="panel"><h2>{request.collaborator.fullName}</h2><dl className="specifications">{[["CPF", request.collaborator.cpf], ["E-mail", request.collaborator.email], ["Setor", request.collaborator.department], ["Telefone", request.collaborator.phone]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl></section><section className="panel"><h2>Itens solicitados</h2>{request.items.map((item) => <div className="order-line" key={item.id}><div><strong>{item.product.name}</strong><p>{item.quantity} × {formatMoney(item.unitPriceSnapshot)}</p></div><strong>{formatMoney(item.unitPriceSnapshot.times(item.quantity))}</strong></div>)}<div className="order-total"><span>Total</span><strong>{formatMoney(request.total)}</strong></div></section><p className="notice">{requestDisclaimer}</p><RequestStatusForm id={request.id} version={request.updatedAt.toISOString()} status={request.status} /></>;
}
