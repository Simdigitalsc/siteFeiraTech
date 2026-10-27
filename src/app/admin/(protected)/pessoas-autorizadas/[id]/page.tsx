import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminPerson } from "@/lib/admin";
import { RecordAction } from "@/components/admin/forms";
export default async function AuthorizedPersonDetail({ params }: { params: Promise<{ id: string }> }) {
  const person = await getAdminPerson((await params).id);
  if (!person) notFound();
  return <><Link href="/admin/pessoas-autorizadas" className="back-link">← Pessoas autorizadas</Link><h1>{person.name}</h1><section className="panel"><dl className="specifications"><div><dt>CPF</dt><dd>{person.cpf}</dd></div><div><dt>Cargo / Função</dt><dd>{person.role}</dd></div><div><dt>Status</dt><dd>{person.active ? "Ativo" : "Inativo"}</dd></div></dl><p className="muted">Esta pessoa poderá ser selecionada como representante ou testemunha, sem papel fixo no cadastro.</p><div className="row-actions"><Link className="button" href={`/admin/pessoas-autorizadas/${person.id}/editar`}>Editar</Link><RecordAction kind="person" operation="active" active={!person.active} id={person.id} label={person.active ? "Desativar" : "Ativar"} /></div></section></>;
}
