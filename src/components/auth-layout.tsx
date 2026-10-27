import Link from "next/link";
import { Brand } from "@/components/brand";

export function AuthLayout({ admin = false, children }: { admin?: boolean; children: React.ReactNode }) {
  return <main className="auth-layout">
    <aside className="auth-story"><Brand /><div><p className="eyebrow">{admin ? "GESTÃO SIMPLES" : "UMA NOVA OPORTUNIDADE"}</p>
      <h1>Tecnologia que circula.<br />{admin ? "Gestão que flui." : "Oportunidades para você."}</h1>
      <p>{admin ? "Gerencie o catálogo da feira de maneira simples, transparente e eficiente." : "Entre para participar da feira interna de equipamentos da Sim Digital."}</p>
    </div><small>Sim Digital · Uso interno</small></aside>
    <section className="auth-content"><Link href="/" className="back-link">← Voltar para a feira</Link><div className="auth-card">{children}</div></section>
  </main>;
}
