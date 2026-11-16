import Link from "next/link";
import { notFound } from "next/navigation";
import { saleQueries } from "@/lib/sale-runtime";
import { saleCode } from "@/lib/sale-utils";
import { SnapshotDetails } from "@/components/sale-snapshot";
import { SaleReceipts } from "@/components/receipts";
import { OrderTermDetails } from "@/components/order-term-details";
import { readOrderTerm } from "@/lib/order-term";
export default async function SaleDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const sale = await saleQueries.detail((await params).id); if (!sale) notFound();
  const term = sale.order?.snapshot ? readOrderTerm(sale.order.snapshot) : null;
  return <><Link href="/admin/vendas" className="back-link">← Vendas</Link><h1>{saleCode(sale.number)}</h1>{(await searchParams).created === "1" && <p className="notice notice-success">Venda confirmada, unidades baixadas e termo armazenado. O histórico de cada equipamento permanece na listagem.</p>}<p className="muted">{sale.status === "COMPLETED" ? "Concluída" : sale.status === "CANCELLED" ? "Cancelada" : "Rascunho"} · Os dados abaixo são os dados congelados da venda.</p>{term ? <OrderTermDetails term={term} /> : sale.snapshot ? <SnapshotDetails snapshot={sale.snapshot} /> : <p className="notice">Este registro legado ainda não possui snapshot de venda.</p>}{term && <p className="notice">Os recebimentos abaixo representam o rateio deste equipamento. O termo apresenta o total e as parcelas do pedido inteiro.</p>}<SaleReceipts saleId={sale.id}/><section className="panel"><h2>Documentos</h2>{sale.documents.map((document) => <div className="row-actions" key={document.id}><strong>{document.type === "PURCHASE_TERM" ? "Termo de compra" : "Recibo de entrega"}</strong><a className="button" href={`/documentos/${document.id}`} target="_blank" rel="noopener noreferrer">Visualizar termo</a><a className="button button-soft" href={`/documentos/${document.id}?download=1`}>Baixar PDF</a></div>)}{!sale.documents.length && <p className="muted">Nenhum documento associado.</p>}</section></>;
}
