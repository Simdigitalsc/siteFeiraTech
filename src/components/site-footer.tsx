import Link from "next/link";
import { Brand } from "@/components/brand";

export function SiteFooter() {
  return <footer className="site-footer"><div className="container">
    <div className="footer-top"><Brand /><p>Uma iniciativa interna para dar uma nova oportunidade à tecnologia.</p></div>
    <div className="footer-bottom"><span>Uso exclusivo para colaboradores Sim Digital.</span><Link href="/admin/login">Acesso administrativo →</Link></div>
  </div></footer>;
}
