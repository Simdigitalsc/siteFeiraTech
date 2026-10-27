import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import Image from "next/image";
import { purchaseService } from "@/lib/purchase-runtime";
import { formatMoney } from "@/lib/catalog";
import { requestDisclaimer } from "@/lib/request-utils";
import { CartQuantity, RemoveCartItem } from "@/components/purchase-controls";

export const dynamic = "force-dynamic";
export default async function CartPage() {
  const cart = await purchaseService.getCart();
  const invalid = cart.items.some((item) => !item.available || item.quantity > item.stock);
  return <div className="cart-container section-space"><p className="eyebrow">SEU PEDIDO</p><div className="section-heading"><h1>Carrinho</h1><Link href="/minha-conta">Minha conta →</Link></div><hr />{!cart.items.length ? <div className="empty-panel"><span className="round-icon"><ShoppingCart size={25} /></span><h2>Seu carrinho está vazio</h2><p>Encontre uma nova oportunidade para bons equipamentos.</p><Link href="/#equipamentos" className="button">Explorar equipamentos</Link></div> : <>
    <div className="section-heading"><p>{cart.count} itens · preços atuais do catálogo</p><RemoveCartItem /></div>
    <div className="cart-layout"><div>{cart.items.map((item) => <article className="cart-line panel" key={item.productId}>
      <Image src={item.image} alt={item.imageAlt} width={130} height={95} unoptimized /><div className="cart-line-info"><h2>{item.name}</h2><p>{formatMoney(item.unitPrice)} por unidade</p><p className="field-help">{item.stock} unidades disponíveis</p>{(!item.available || item.quantity > item.stock) && <p className="notice notice-error" role="alert">{!item.available ? "Produto indisponível no catálogo. Remova o item para continuar." : "O estoque mudou. Ajuste a quantidade ou remova o produto."}</p>}<CartQuantity productId={item.productId} quantity={item.quantity} stock={item.available ? item.stock : 0} /><RemoveCartItem productId={item.productId} /></div><strong>{formatMoney(item.subtotal)}</strong>
    </article>)}</div><aside className="panel cart-summary"><h2>Resumo</h2><p>{cart.count} itens</p><div className="order-total"><span>Total</span><strong>{formatMoney(cart.total)}</strong></div>{invalid ? <p className="notice notice-error">Ajuste os itens indisponíveis antes de continuar.</p> : <Link href="/carrinho/conferir" prefetch={false} className="button">Finalizar solicitação</Link>}<p className="field-help">Preços e disponibilidade serão conferidos novamente antes do envio.</p></aside></div><p className="notice">{requestDisclaimer}</p>
  </>}</div>;
}
