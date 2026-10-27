import Link from "next/link";
import { saleService } from "@/lib/sale-runtime";
import { saleErrorMessage } from "@/lib/sale-service";
import { saleCode } from "@/lib/sale-utils";
import { SnapshotDetails } from "@/components/sale-snapshot";
import { ConfirmSaleForm } from "@/components/sale-forms";
import { requestCode } from "@/lib/request-utils";
export default async function SaleReview({ params }: { params: Promise<{ id: string }> }) {
  let review;
  try { review = await saleService.review((await params).id); }
  catch (error) { return <><h1>Conferência da venda</h1><p className="notice notice-error">{saleErrorMessage(error)}</p><Link href="/admin/solicitacoes" className="button">Voltar às solicitações</Link></>; }
  if (review.confirmed) return <><h1>Venda já confirmada</h1><p className="notice notice-success">A repetição desta confirmação não gera novas vendas.</p>{review.conversion.sales.map((sale) => <p key={sale.id}><Link href={`/admin/vendas/${sale.id}`}>{saleCode(sale.number)} →</Link></p>)}</>;
  return <><h1>Conferência da venda</h1><p className="muted">{requestCode(review.requestNumber)} · {review.snapshots.length} vendas individuais serão criadas.</p>{review.snapshots.map((snapshot, index) => <section key={index}><h2>Equipamento {index + 1}</h2><SnapshotDetails snapshot={snapshot} /></section>)}<ConfirmSaleForm id={review.conversion.id} /></>;
}
