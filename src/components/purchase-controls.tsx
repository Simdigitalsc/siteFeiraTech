"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { addToCart, changeCart, submitRequest, type PurchaseState } from "@/app/actions/purchase";

function Feedback({ state }: { state: PurchaseState }) {
  return <>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}{state.success && <p className="cart-feedback" role="status">{state.success} <Link href="/carrinho">Ver carrinho →</Link></p>}</>;
}
export function AddToCart({ productId, stock, detail = false }: { productId: string; stock: number; detail?: boolean }) {
  const [state, action, pending] = useActionState(addToCart, {});
  return <form action={action} className="add-cart-form"><input type="hidden" name="productId" value={productId} /><input type="hidden" name="next" value={`/produtos/${productId}`} />
    {detail ? <label>Quantidade<input type="number" name="quantity" min={1} max={Math.min(stock, 999)} defaultValue={1} required disabled={pending || !stock} /></label> : <input type="hidden" name="quantity" value="1" />}
    <button className="button" disabled={pending || stock === 0}><ShoppingCart size={17} />{pending ? "Adicionando…" : stock === 0 ? "Esgotado" : "Adicionar ao carrinho"}</button><Feedback state={state} />
  </form>;
}
export function CartQuantity({ productId, quantity, stock }: { productId: string; quantity: number; stock: number }) {
  const [state, action, pending] = useActionState(changeCart, {});
  return <form action={action} className="cart-quantity-form"><input type="hidden" name="productId" value={productId} /><input type="hidden" name="operation" value="quantity" /><div className="quantity-control">
    <button name="quantity" value={quantity - 1} disabled={pending || quantity <= 1} aria-label="Diminuir quantidade">−</button><output aria-label="Quantidade">{quantity}</output><button name="quantity" value={quantity + 1} disabled={pending || quantity >= Math.min(stock, 999)} aria-label="Aumentar quantidade">+</button>
  </div>{quantity > stock && stock > 0 && <button className="text-button" name="quantity" value={stock} disabled={pending}>Ajustar para {stock}</button>}{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}</form>;
}
export function RemoveCartItem({ productId }: { productId?: string }) {
  const [state, action, pending] = useActionState(changeCart, {});
  return <form action={action} onSubmit={(e) => { if (!productId && !window.confirm("Esvaziar seu carrinho?")) e.preventDefault(); }}><input type="hidden" name="operation" value={productId ? "remove" : "clear"} />{productId && <input type="hidden" name="productId" value={productId} />}<button className="text-button danger-text" disabled={pending}>{pending ? "Aguarde…" : productId ? "Remover" : "Esvaziar carrinho"}</button>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}</form>;
}
export function SubmitRequestForm({ checkoutToken }: { checkoutToken: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (_previous: PurchaseState, form: FormData): Promise<PurchaseState> => {
    const result = await submitRequest(form);
    if (result.error) return { error: result.error };
    if (result.id) {
      // A tentativa de abrir acontece somente após o servidor confirmar a gravação.
      // Caso o navegador bloqueie a nova janela, a confirmação mantém um link normal.
      if (result.whatsapp) window.open(result.whatsapp, "_blank", "noopener,noreferrer");
      router.push(`/minha-conta/solicitacoes/${result.id}?enviada=1`);
    }
    return { success: "Solicitação registrada." };
  }, {});
  return <form action={action}><input type="hidden" name="checkoutToken" value={checkoutToken} /><button className="button" disabled={pending}>{pending ? "Registrando solicitação…" : "Enviar solicitação"}</button>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}<Link className="back-link" href="/carrinho">← Voltar ao carrinho para ajustar</Link></form>;
}
