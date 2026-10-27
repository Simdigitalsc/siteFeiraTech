import { getAdminAuthorizedPeople } from "@/lib/admin";
export default async function AuthorizedPeoplePage() {
  const people = await getAdminAuthorizedPeople();
  return <><h1>Pessoas autorizadas</h1><p className="muted">Representantes e testemunhas selecionáveis por venda.</p><div className="notice">Não há testemunhas fixas. Os formulários de cadastro, edição e ativação serão habilitados posteriormente.</div><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Nome</th><th>Cargo / função</th><th>Status</th></tr></thead><tbody>{people.map((p) => <tr key={p.id}><td>{p.name}</td><td>{p.role}</td><td>{p.active ? "Ativo" : "Inativo"}</td></tr>)}</tbody></table></div>{!people.length && <p className="empty-table">Nenhuma pessoa autorizada cadastrada.</p>}</section></>;
}
