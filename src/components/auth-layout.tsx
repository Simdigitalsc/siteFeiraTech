import Link from "next/link";
import { Brand } from "@/components/brand";
import { getPublicCompany } from "@/lib/settings";

export async function AuthLayout({ admin = false, children }: { admin?: boolean; children: React.ReactNode }) {
  const { companyName } = await getPublicCompany();
  return <main className="auth-layout">
    <aside className="auth-story"><Brand /><div><p className="eyebrow">{admin ? "GESTÃO SIMPLES" : "UMA NOVA OPORTUNIDADE"}</p>
      <h1>Tecnologia que circula.<br />{admin ? "Gestão que flui." : "Oportunidades para você."}</h1>
      <p>{admin ? "Gerencie o catálogo da feira de maneira simples, transparente e eficiente." : `Entre para participar da feira interna de equipamentos da ${companyName}.`}</p>
    </div><small>{companyName} · Uso interno</small></aside>
    <section className="auth-content"><Link href="/" className="back-link">← Voltar para a feira</Link><div className="auth-card">{children}</div></section>
  </main>;
}
