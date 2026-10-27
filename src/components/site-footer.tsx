import Link from "next/link";
import { Brand } from "@/components/brand";
import { getPublicCompany } from "@/lib/settings";

export async function SiteFooter() {
  const { companyName } = await getPublicCompany();
  return <footer className="site-footer"><div className="container">
    <div className="footer-top"><Brand /><p>Uma iniciativa interna para dar uma nova oportunidade à tecnologia.</p></div>
    <div className="footer-bottom"><span>Uso exclusivo para colaboradores {companyName}.</span><Link href="/admin/login">Acesso administrativo →</Link></div>
  </div></footer>;
}
