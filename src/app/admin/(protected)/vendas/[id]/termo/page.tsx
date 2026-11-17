import Link from "next/link";
import { termRevisionService } from "@/lib/sale-runtime";
import { saleErrorMessage } from "@/lib/sale-service";
import { saleCode } from "@/lib/sale-utils";
import { TermRevisionForm } from "@/components/term-revision-form";
export default async function ReviseSaleTerm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; let options;
  try { options = await termRevisionService.options(id); }
  catch (error) { return <><h1>Revisar termo</h1><p className="notice notice-error">{saleErrorMessage(error)}</p><Link href={`/admin/vendas/${id}`} className="button button-soft">Voltar à venda</Link></>; }
  return <><Link className="back-link" href={`/admin/vendas/${id}`}>← Voltar à venda</Link><h1>Revisar termo · {saleCode(options.termNumber)}</h1><p className="muted">Nova versão {options.number} · {options.unitCount} {options.unitCount === 1 ? "equipamento" : "equipamentos"}. {options.orderId ? "A revisão vale para todos os equipamentos do pedido." : "O registro original da venda será preservado."}</p><TermRevisionForm {...options} /></>;
}
