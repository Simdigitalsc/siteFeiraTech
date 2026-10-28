import Link from "next/link";
import { notFound } from "next/navigation";
import { saleService } from "@/lib/sale-runtime";
import { saleErrorMessage } from "@/lib/sale-service";
import { requestCode, maskCpf } from "@/lib/request-utils";
import { formatMoney } from "@/lib/catalog";
import { ConversionForm } from "@/components/sale-forms";
export default async function ConvertRequest({ params }: { params: Promise<{ id: string; itemId: string }> }) {
  const { id, itemId } = await params; let options;
  try { options = await saleService.options(itemId); }
  catch (error) { return <><h1>Converter em venda</h1><p className="notice notice-error">{saleErrorMessage(error)}</p><Link href={`/admin/solicitacoes/${id}`} className="button button-soft">Voltar à solicitação</Link></>; }
  if (options.item.requestId !== id) notFound();
  return <><Link className="back-link" href={`/admin/solicitacoes/${id}`}>← {requestCode(options.item.request.number)}</Link><h1>Converter em venda</h1><section className="panel"><h2>{options.item.product.name}</h2><p>{options.item.quantity} unidades · {formatMoney(options.item.unitPriceSnapshot)} por unidade na solicitação</p><p>{options.item.request.collaborator.fullName} · CPF {maskCpf(options.item.request.collaborator.cpf)}</p><p className="muted">{options.item.request.collaborator.email} · {options.item.request.collaborator.department} · {options.item.request.collaborator.phone}</p></section>{options.units.length < options.item.quantity && <p className="notice notice-error">Há {options.units.length} unidades disponíveis, mas o item solicita {options.item.quantity}. Nenhuma unidade será vendida parcialmente.</p>}{options.people.length < 2 && <p className="notice notice-error">Cadastre ao menos duas pessoas autorizadas ativas: representante e testemunha.</p>}<ConversionForm requestItemId={itemId} quantity={options.item.quantity} price={options.item.unitPriceSnapshot.toFixed(2)} today={new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })} units={options.units.map(({ id, assetNumber, serialNumber, accessories, condition, operatingCondition, knownDefects }) => ({ id, assetNumber, serialNumber, accessories, condition, operatingCondition, knownDefects }))} people={options.people.map(({ id, name, role }) => ({ id, name, role }))} /></>;
}
