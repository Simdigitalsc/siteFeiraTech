"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Package, Users, UserRoundCheck, ReceiptText, Settings } from "lucide-react";
const items = [
  ["/admin", "Dashboard", LayoutDashboard], ["/admin/produtos", "Produtos", Package],
  ["/admin/dashboard-vendas", "Dashboard de Vendas", LayoutDashboard], ["/admin/relatorios", "Relatórios", ReceiptText],
  ["/admin/colaboradores", "Colaboradores", Users], ["/admin/pessoas-autorizadas", "Pessoas autorizadas", UserRoundCheck],
  ["/admin/administradores", "Administradores", Users],
  ["/admin/solicitacoes", "Solicitações", ReceiptText],
  ["/admin/vendas", "Vendas", ReceiptText], ["/admin/configuracoes", "Configurações", Settings],
] as const;
export function AdminNav() {
  const path = usePathname();
  return <nav aria-label="Administração" className="admin-nav">{items.map(([href, label, Icon]) => <Link key={href} href={href} aria-current={(href === "/admin" ? path === href : path.startsWith(href)) ? "page" : undefined}><Icon size={17} />{label}</Link>)}</nav>;
}
