import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { Brand } from "@/components/brand";

export function SiteHeader() {
  return <header className="site-header"><div className="container header-inner">
    <Brand />
    <nav className="public-nav" aria-label="Navegação principal">
      <Link href="/">Início</Link><Link href="/#equipamentos">Equipamentos</Link><Link href="/#como-funciona">Como funciona</Link>
    </nav>
    <div className="header-actions"><Link href="/entrar" className="login-link">Entrar</Link>
      <Link href="/carrinho" className="button button-dark"><ShoppingCart size={18} /><span>Carrinho</span></Link>
    </div>
  </div></header>;
}
