import Link from "next/link";
import { requireCollaborator } from "@/lib/auth";
import { purchaseService } from "@/lib/purchase-runtime";
import { purchaseErrorMessage } from "@/lib/purchase-service";
import { formatMoney } from "@/lib/catalog";
import { maskCpf, requestDisclaimer } from "@/lib/request-utils";
import { SubmitRequestForm } from "@/components/purchase-controls";

export default async function CheckoutPage() {
  await requireCollaborator("/carrinho/conferir");
  let review;
  try { review = await purchaseService.review(); }
  catch (error) { return <div className="cart-container section-space"><h1>Confira seu carrinho</h1><p className="notice notice-error" role="alert">{purchaseErrorMessage(error)}</p><Link href="/carrinho" className="button">Ajustar carrinho</Link></div>; }
  return <div className="cart-container section-space"><Link href="/carrinho" className="back-link">← Carrinho</Link><p className="eyebrow">CONFIRA ANTES DE ENVIAR</p><h1>Finalizar solicitação</h1><section className="panel"><h2>Seus dados</h2><dl className="specifications"><div><dt>Colaborador</dt><dd>{review.collaborator.fullName}</dd></div><div><dt>CPF</dt><dd>{maskCpf(review.collaborator.cpf)}</dd></div><div><dt>Setor</dt><dd>{review.collaborator.department || "Não informado"}</dd></div></dl></section>
    <section className="panel"><h2>Itens da solicitação</h2>{review.cart.items.map((item) => <div className="order-line" key={item.productId}><div><strong>{item.name}</strong><p>{item.quantity} × {formatMoney(item.unitPrice)}</p></div><strong>{formatMoney(item.subtotal)}</strong></div>)}<div className="order-total"><span>Total da solicitação</span><strong>{formatMoney(review.cart.total)}</strong></div></section><p className="notice">{requestDisclaimer}</p><SubmitRequestForm checkoutToken={review.checkoutToken} />
  </div>;
}
