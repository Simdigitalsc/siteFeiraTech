import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { Brand } from "@/components/brand";
import { getSession } from "@/lib/auth";
import { purchaseService } from "@/lib/purchase-runtime";

export async function SiteHeader() {
  const session = await getSession("COLLABORATOR");
  const count = session ? (await purchaseService.getCart()).count : 0;
  return <header className="site-header"><div className="container header-inner">
    <Brand />
    <nav className="public-nav" aria-label="Navegação principal">
      <Link href="/">Início</Link><Link href="/#equipamentos">Equipamentos</Link><Link href="/#como-funciona">Como funciona</Link>
    </nav>
    <div className="header-actions"><Link href={session ? "/minha-conta" : "/entrar"} className="login-link">{session ? "Minha conta" : "Entrar"}</Link>
      <Link href="/carrinho" className="button button-dark"><ShoppingCart size={18} /><span>Carrinho</span><span className="cart-count" aria-label={`${count} itens no carrinho`}>{count}</span></Link>
    </div>
  </div></header>;
}
