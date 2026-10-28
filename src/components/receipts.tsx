import { financeService } from "@/lib/finance-runtime";
import { formatDate } from "@/lib/sale-utils";
import { reportMoney } from "@/lib/finance-export";
import { ReceiptControl } from "./receipt-controls";
export async function SaleReceipts({ saleId }: { saleId: string }) {
  const payments = await financeService.receipts(saleId);
  return <section className="panel"><h2>Recebimentos</h2><p className="muted">A venda concluída não confirma pagamento. Registre somente valores efetivamente recebidos. A parcela 0 representa a entrada, quando houver.</p>{!payments.length ? <p>Não há plano financeiro para este registro.</p> : <div className="table-scroll"><table><thead><tr><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Status</th><th>Recebida em</th><th>Ação</th></tr></thead><tbody>{payments.map(p=><tr key={p.id}><td>{p.installmentNumber===0?"Entrada":p.installmentNumber}</td><td>{formatDate(p.dueDate)}</td><td>{reportMoney(p.amount.toFixed(2))}</td><td>{p.status==="PAID"?"Recebida":p.status==="PENDING"?"Pendente":"Cancelada"}</td><td>{p.paidAt?p.paidAt.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—"}</td><td>{p.status!=="CANCELLED"&&<ReceiptControl key={`${p.id}-${p.updatedAt.toISOString()}`} id={p.id} version={p.updatedAt.toISOString()} reverse={p.status==="PAID"}/>}</td></tr>)}</tbody></table></div>}
    {!!payments.flatMap(p=>p.events).length&&<details className="receipt-audit"><summary>Histórico de baixas e reversões</summary>{payments.flatMap(p=>p.events.map(event=><p key={event.id}>Parcela {p.installmentNumber===0?"Entrada":p.installmentNumber} · {event.action==="PAID"?"Recebimento":"Reversão"} · {event.admin.name} · {event.createdAt.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}{event.reason?` · ${event.reason}`:""}</p>))}</details>}
  </section>;
}
