import Link from "next/link";
import { listAdminCollaborators } from "@/lib/admin";
import { listParams } from "@/lib/admin-validation";
import { ListControls, Pagination } from "@/components/admin/list-controls";
import { RecordAction } from "@/components/admin/forms";
export default async function CollaboratorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = listParams(await searchParams);
  const result = await listAdminCollaborators(params);
  return <><div className="section-heading"><div><h1>Colaboradores</h1><p>Cadastros, acesso e histórico dos participantes.</p></div><Link className="button" href="/admin/colaboradores/novo">+ Novo colaborador</Link></div><ListControls values={params} /><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Nome</th><th>CPF</th><th>E-mail</th><th>Setor</th><th>Telefone</th><th>Status</th><th>Ações</th></tr></thead><tbody>{result.items.map((person) => <tr key={person.id}><td>{person.fullName}</td><td>{person.cpf}</td><td>{person.email}</td><td>{person.department || "—"}</td><td>{person.phone || "—"}</td><td>{person.active ? "Ativo" : "Inativo"}</td><td><div className="row-actions"><Link href={`/admin/colaboradores/${person.id}`}>Visualizar / Histórico</Link><Link href={`/admin/colaboradores/${person.id}/editar`}>Editar</Link><Link href={`/admin/colaboradores/${person.id}/senha`}>Redefinir senha</Link><RecordAction id={person.id} kind="collaborator" operation="active" active={!person.active} label={person.active ? "Desativar" : "Ativar"} /><RecordAction id={person.id} kind="collaborator" operation="delete" label="Excluir" /></div></td></tr>)}</tbody></table></div>{!result.items.length && <div className="empty-panel"><p>Nenhum colaborador cadastrado para estes filtros.</p><Link className="button" href="/admin/colaboradores/novo">+ Novo colaborador</Link></div>}</section><Pagination result={result} params={params} /></>;
}
