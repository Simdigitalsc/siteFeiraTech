import Link from "next/link";
import { adminAccounts } from "@/lib/admin-account-runtime";
import { requireAdmin } from "@/lib/auth";
import { listParams } from "@/lib/admin-validation";
import { ListControls, Pagination } from "@/components/admin/list-controls";
import { AdminActiveButton } from "@/components/admin/account-forms";
export default async function Administrators({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireAdmin(), params = listParams(await searchParams);
  const result = await adminAccounts.list({ q: params.q, status: ["active", "inactive"].includes(params.status) ? params.status : "", page: params.page });
  return <><div className="section-heading"><div><h1>Administradores</h1><p>Gerencie contas e acesso ao painel administrativo.</p></div><Link className="button" href="/admin/administradores/novo">+ Novo administrador</Link></div><ListControls values={params} /><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Status</th><th>Criado em</th><th>Ações</th></tr></thead><tbody>{result.items.map(person => <tr key={person.id}><td>{person.name}</td><td>{person.email}</td><td>{person.active ? "Ativo" : "Inativo"}</td><td>{person.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td><div className="row-actions"><Link href={`/admin/administradores/${person.id}`}>Ver</Link><Link href={`/admin/administradores/${person.id}/editar`}>Editar</Link><Link href={person.id === actor.ownerId ? "/admin/perfil/senha" : `/admin/administradores/${person.id}/senha`}>{person.id === actor.ownerId ? "Alterar senha" : "Redefinir senha"}</Link><AdminActiveButton account={{ ...person, version: person.updatedAt.toISOString() }} self={person.id === actor.ownerId} /></div></td></tr>)}</tbody></table></div>{!result.items.length && <div className="empty-panel"><p>Nenhum administrador encontrado para estes filtros.</p><Link href="/admin/administradores/novo" className="button">+ Novo administrador</Link></div>}</section><Pagination result={result} params={params} /></>;
}
