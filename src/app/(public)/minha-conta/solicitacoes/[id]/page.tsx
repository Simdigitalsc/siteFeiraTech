import Link from "next/link";
import { notFound } from "next/navigation";
import { purchaseService } from "@/lib/purchase-runtime";
import { requestCode, requestDisclaimer, requestStatuses } from "@/lib/request-utils";
import { formatMoney } from "@/lib/catalog";

export default async function MyRequest({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ enviada?: string }> }) {
  const request = await purchaseService.requestDetail((await params).id);
  if (!request) notFound();
  const sent = (await searchParams).enviada === "1";
  return <div className="cart-container section-space"><Link href="/minha-conta" className="back-link">← Minhas solicitações</Link><p className="eyebrow">SUA SOLICITAÇÃO</p><h1>{requestCode(request.number)}</h1>{sent && <p className="notice notice-success" role="status">Solicitação registrada com sucesso! Ela já está salva, mesmo se o WhatsApp não abrir.</p>}<p>{request.completedAt ? "Concluída em vendas · Consulte Minhas compras para os termos" : requestStatuses[request.status]} · {request.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p><section className="panel"><h2>Itens e valores solicitados</h2>{request.items.map((item, index) => <div className="order-line" key={index}><div><strong>{item.name}</strong><p>{item.quantity} × {formatMoney(item.unitPrice)}</p></div><strong>{formatMoney(Number(item.unitPrice) * item.quantity)}</strong></div>)}<div className="order-total"><span>Total</span><strong>{formatMoney(request.total)}</strong></div></section><p className="notice">{requestDisclaimer}</p>
    {request.whatsapp ? <><a className="button" href={request.whatsapp} target="_blank" rel="noopener noreferrer">Abrir WhatsApp da TI</a><p className="field-help">A mensagem está pronta. Confira e confirme o envio no WhatsApp. Se a nova janela foi bloqueada, use o botão acima.</p></> : <p className="notice">O WhatsApp da TI ainda não foi configurado. Sua solicitação está registrada; entre em contato com a TI pelos canais internos.</p>}
  </div>;
}
