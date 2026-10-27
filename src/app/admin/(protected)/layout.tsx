import { Brand } from "@/components/brand";
import { AdminNav } from "@/components/admin-nav";
import { requireAdmin } from "@/lib/auth";
import { logoutAdmin } from "@/app/actions/auth";
import { AdminNoticeProvider } from "@/components/admin/notifications";

export const dynamic = "force-dynamic";
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  return <div className="admin-shell"><aside className="admin-sidebar"><Brand admin /><AdminNav /><form action={logoutAdmin}><button className="sidebar-logout">← Sair</button></form></aside><div className="admin-main"><header className="admin-header"><div><p className="eyebrow">PAINEL ADMINISTRATIVO</p><p>Gestão da Feira Tech</p></div><span className="admin-avatar" title={session.name}>{session.name.slice(0, 2).toUpperCase()}</span></header><main id="conteudo"><AdminNoticeProvider>{children}</AdminNoticeProvider></main></div></div>;
}
