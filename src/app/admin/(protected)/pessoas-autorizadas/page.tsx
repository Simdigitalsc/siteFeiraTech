import Link from "next/link";
import { listAdminPeople } from "@/lib/admin";
import { listParams } from "@/lib/admin-validation";
import { ListControls, Pagination, SavedNotice } from "@/components/admin/list-controls";
import { RecordAction } from "@/components/admin/forms";
export default async function AuthorizedPeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const params = listParams(query);
  const result = await listAdminPeople(params);
  return <><div className="section-heading"><div><h1>Pessoas autorizadas</h1><p>Representantes e testemunhas selecionáveis a cada venda.</p></div><Link href="/admin/pessoas-autorizadas/novo" className="button">+ Nova pessoa</Link></div><SavedNotice saved={typeof query.saved === "string" ? query.saved : undefined} /><ListControls values={params} /><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Nome</th><th>CPF</th><th>Cargo / Função</th><th>Status</th><th>Ações</th></tr></thead><tbody>{result.items.map((person) => <tr key={person.id}><td>{person.name}</td><td>{person.cpf}</td><td>{person.role}</td><td>{person.active ? "Ativo" : "Inativo"}</td><td><div className="row-actions"><Link href={`/admin/pessoas-autorizadas/${person.id}`}>Ver</Link><Link href={`/admin/pessoas-autorizadas/${person.id}/editar`}>Editar</Link><RecordAction id={person.id} kind="person" operation="active" active={!person.active} label={person.active ? "Desativar" : "Ativar"} /><RecordAction id={person.id} kind="person" operation="delete" label="Excluir" /></div></td></tr>)}</tbody></table></div>{!result.items.length && <div className="empty-panel"><p>Nenhuma pessoa autorizada cadastrada para estes filtros.</p><Link href="/admin/pessoas-autorizadas/novo" className="button">+ Nova pessoa</Link></div>}</section><Pagination result={result} params={params} /></>;
}
