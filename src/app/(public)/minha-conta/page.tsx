import Link from "next/link";
import { purchaseService } from "@/lib/purchase-runtime";
import { maskCpf, requestCode, requestStatuses } from "@/lib/request-utils";
import { formatMoney } from "@/lib/catalog";
import { logoutCollaborator } from "@/app/actions/auth";
import { PurchaseHistory } from "@/components/purchase-history";

export default async function MyAccount() {
  const { profile, requests, sales } = await purchaseService.account();
  return <div className="container section-space"><div className="section-heading"><div><p className="eyebrow">ÁREA DO COLABORADOR</p><h1>Minha conta</h1></div><form action={logoutCollaborator}><button className="button button-soft">Sair da conta</button></form></div><section className="panel account-profile"><h2>{profile.fullName}</h2><dl className="specifications">{[["E-mail", profile.email], ["CPF", maskCpf(profile.cpf)], ["Setor", profile.department], ["Telefone", profile.phone]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl></section>
    <h2>Minhas solicitações</h2>{requests.length ? <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Número</th><th>Data</th><th>Itens</th><th>Valor</th><th>Status</th><th>Detalhes</th></tr></thead><tbody>{requests.map((request) => <tr key={request.id}><td>{requestCode(request.number)}</td><td>{request.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td>{request.itemCount}</td><td>{formatMoney(request.total)}</td><td>{request.completedAt ? "Concluída em vendas" : requestStatuses[request.status]}</td><td><Link href={`/minha-conta/solicitacoes/${request.id}`}>Ver detalhes →</Link></td></tr>)}</tbody></table></div></section> : <div className="empty-panel"><h3>Você ainda não tem solicitações</h3><p>Explore os equipamentos e monte seu carrinho.</p><Link href="/#equipamentos" className="button">Explorar equipamentos</Link></div>}
    <PurchaseHistory sales={sales} />
  </div>;
}
