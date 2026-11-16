import Link from "next/link";
import { orderSaleService } from "@/lib/sale-runtime";
import { saleErrorMessage } from "@/lib/sale-service";
import { saleCode } from "@/lib/sale-utils";
import { OrderTermDetails } from "@/components/order-term-details";
import { ConfirmOrderSaleForm } from "@/components/order-sale-form";
export default async function OrderReview({ params }: { params: Promise<{ id: string }> }) {
  let review;
  try { review = await orderSaleService.review((await params).id); }
  catch (error) { return <><h1>Conferência do pedido</h1><p className="notice notice-error">{saleErrorMessage(error)}</p><Link className="button" href="/admin/solicitacoes">Voltar às solicitações</Link></>; }
  return <><h1>{review.confirmed ? "Pedido já confirmado" : "Conferência do pedido inteiro"}</h1><OrderTermDetails term={review.term} />{review.confirmed ? <section className="panel"><p className="notice notice-success">A repetição não gera novas vendas nem novos documentos.</p>{review.order.sales.map(sale => <p key={sale.id}><Link href={`/admin/vendas/${sale.id}`}>{saleCode(sale.number)} →</Link></p>)}</section> : <ConfirmOrderSaleForm id={review.order.id} />}</>;
}
