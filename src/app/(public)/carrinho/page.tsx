import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { requireCollaborator } from "@/lib/auth";
import { logoutCollaborator } from "@/app/actions/auth";

export const dynamic = "force-dynamic";
export default async function CartPage() {
  const session = await requireCollaborator();
  return <div className="cart-container section-space"><p className="eyebrow">SEU PEDIDO</p><div className="section-heading"><h1>Carrinho</h1><form action={logoutCollaborator}><button className="text-button">Sair da conta</button></form></div><hr /><p className="muted">Olá, {session.name}.</p><div className="empty-panel"><span className="round-icon"><ShoppingCart size={25} /></span><h2>Seu carrinho está vazio</h2><p>Encontre uma nova oportunidade para bons equipamentos.</p><Link href="/#equipamentos" className="button">Explorar equipamentos</Link></div><div className="notice">Acesso autenticado disponível. A montagem e o envio de solicitações serão implementados na próxima etapa.</div></div>;
}
