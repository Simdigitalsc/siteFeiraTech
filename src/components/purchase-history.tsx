import Link from "next/link";
import type { Prisma, SaleSnapshot, PaymentMethod } from "@prisma/client";
import { formatMoney } from "@/lib/catalog";
import { formatDate, paymentLabels, saleCode } from "@/lib/sale-utils";
import { formatEquipmentIdentifier } from "@/lib/equipment";
import { installmentDescription } from "@/lib/installments";
type HistoricalSale = { id: string; number: number; status: string; saleDate: Date; totalValue: Prisma.Decimal; installmentCount: number; installmentValue: Prisma.Decimal; paymentMethod: PaymentMethod; snapshot: SaleSnapshot | null; documents: { id: string; type: string; fileName: string }[]; order?: { documents: { id: string; type: string; fileName: string }[] } | null };
export function PurchaseHistory({ sales, admin = false }: { sales: HistoricalSale[]; admin?: boolean }) {
  return <section><h2>{admin ? "Compras e documentos" : "Minhas compras"}</h2>{!sales.length && <p className="panel muted">Nenhuma compra registrada.</p>}{sales.map((sale) => {
    const snapshot = sale.snapshot;
    const documents = [...new Map([...sale.documents, ...(sale.order?.documents ?? [])].map(document => [document.id, document])).values()];
    const count = snapshot?.installmentCount ?? sale.installmentCount;
    return <article className="panel" key={sale.id}><div className="section-heading"><h3>{admin ? <Link href={`/admin/vendas/${sale.id}`}>{saleCode(sale.number)}</Link> : saleCode(sale.number)}</h3><span className="badge badge-green">{sale.status === "COMPLETED" ? "Concluída" : sale.status === "CANCELLED" ? "Cancelada" : "Rascunho"}</span></div><p><strong>{snapshot?.equipmentName ?? "Registro legado sem snapshot"}</strong> · {formatDate(snapshot?.saleDate ?? sale.saleDate)}</p>{snapshot && <><p>{formatEquipmentIdentifier({ assetNumber: snapshot.equipmentAssetNumber, serialNumber: snapshot.equipmentSerial })}</p>{admin && <p>Comprador: {snapshot.collaboratorName}</p>}</>}<p>{formatMoney(snapshot?.totalValue ?? sale.totalValue)} · {paymentLabels[snapshot?.paymentMethod ?? sale.paymentMethod]} · {sale.order ? "Item do pedido com termo compartilhado" : installmentDescription(count, snapshot?.installmentValue ?? sale.installmentValue, snapshot?.lastInstallmentValue)}</p><div className="document-actions">{documents.map((document) => <div className="row-actions" key={document.id}><a className="button button-soft" href={`/documentos/${document.id}`} target="_blank" rel="noopener noreferrer">{document.type === "PURCHASE_TERM" ? "Visualizar termo" : "Visualizar recibo"}</a><a className="text-button" href={`/documentos/${document.id}?download=1`}>Baixar PDF</a></div>)}</div></article>;
  })}</section>;
}
