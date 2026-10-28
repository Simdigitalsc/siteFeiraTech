import { Brand } from "@/components/brand";
import { AdminNav } from "@/components/admin-nav";
import { requireAdmin } from "@/lib/auth";
import { logoutAdmin } from "@/app/actions/auth";
import { AdminNoticeProvider } from "@/components/admin/notifications";
import Link from "next/link";

export const dynamic = "force-dynamic";
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  return <div className="admin-shell"><aside className="admin-sidebar"><Brand admin /><AdminNav /><form action={logoutAdmin}><button className="sidebar-logout">← Sair</button></form></aside><div className="admin-main"><header className="admin-header"><div><p className="eyebrow">PAINEL ADMINISTRATIVO</p><p>Gestão da Feira Tech</p></div><details className="admin-account-menu"><summary aria-label="Menu da conta administrativa" title={session.name}><span className="admin-avatar">{session.name.slice(0, 2).toUpperCase()}</span></summary><nav aria-label="Minha conta administrativa"><Link href="/admin/perfil">Meu perfil</Link><Link href="/admin/perfil/senha">Alterar senha</Link><form action={logoutAdmin}><button>Sair</button></form></nav></details></header><main id="conteudo"><AdminNoticeProvider>{children}</AdminNoticeProvider></main></div></div>;
}
