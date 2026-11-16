import Link from "next/link";
import { orderSaleService } from "@/lib/sale-runtime";
import { saleErrorMessage } from "@/lib/sale-service";
import { requestCode, maskCpf } from "@/lib/request-utils";
import { OrderSaleForm } from "@/components/order-sale-form";

export default async function ConvertOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; let options;
  try { options = await orderSaleService.options(id); }
  catch (error) { return <><h1>Converter pedido inteiro em venda</h1><p className="notice notice-error">{saleErrorMessage(error)}</p><Link className="button button-soft" href={`/admin/solicitacoes/${id}`}>Voltar à solicitação</Link></>; }
  return <><Link className="back-link" href={`/admin/solicitacoes/${id}`}>← {requestCode(options.request.number)}</Link><h1>Converter pedido inteiro em venda</h1><section className="panel"><h2>{options.request.collaborator.fullName}</h2><p>CPF {maskCpf(options.request.collaborator.cpf)} · {options.request.items.length} produtos · um único termo</p></section><OrderSaleForm requestId={id} items={options.request.items.map(item => ({ id: item.id, productId: item.productId, name: item.product.name, quantity: item.quantity, price: item.unitPriceSnapshot.toFixed(2) }))} units={options.units} people={options.people.map(({ id, name, role }) => ({ id, name, role }))} today={new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })} /></>;
}
