import Link from "next/link";
import { getAdminCollaborators } from "@/lib/admin";
export default async function CollaboratorsPage() {
  const collaborators = await getAdminCollaborators();
  return <><h1>Colaboradores</h1><p className="muted">Cadastro e histórico de compras dos participantes.</p><div className="notice">Nesta base, colaboradores podem criar sua conta pelo cadastro público. Gestão administrativa e geração de termos serão implementadas posteriormente.</div><section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Setor</th><th>Status</th><th>Histórico</th></tr></thead><tbody>{collaborators.map((c) => <tr key={c.id}><td>{c.fullName}</td><td>{c.email}</td><td>{c.department}</td><td>{c.active ? "Ativo" : "Inativo"}</td><td><Link href={`/admin/colaboradores/${c.id}`}>Abrir histórico →</Link></td></tr>)}</tbody></table></div>{!collaborators.length && <p className="empty-table">Nenhum colaborador cadastrado.</p>}</section></>;
}
