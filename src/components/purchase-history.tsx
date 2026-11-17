import Link from "next/link";
import type { Prisma, SaleSnapshot, PaymentMethod } from "@prisma/client";
import { formatMoney } from "@/lib/catalog";
import { formatDate, paymentLabels, saleCode } from "@/lib/sale-utils";
import { formatEquipmentIdentifier } from "@/lib/equipment";
import { installmentDescription } from "@/lib/installments";
import { readOrderTerm } from "@/lib/order-term";
type HistoricalDocument = { id: string; type: string; fileName: string; termRevision?: { number: number } | null };
type HistoricalRevision = { number: number; snapshot: Prisma.JsonValue };
type HistoricalSale = { id: string; number: number; status: string; saleDate: Date; totalValue: Prisma.Decimal; installmentCount: number; installmentValue: Prisma.Decimal; paymentMethod: PaymentMethod; snapshot: SaleSnapshot | null; documents: HistoricalDocument[]; termRevisions?: HistoricalRevision[]; order?: { documents: HistoricalDocument[]; termRevisions?: HistoricalRevision[] } | null };
export function PurchaseHistory({ sales, admin = false }: { sales: HistoricalSale[]; admin?: boolean }) {
  return <section><h2>{admin ? "Compras e documentos" : "Minhas compras"}</h2>{!sales.length && <p className="panel muted">Nenhuma compra registrada.</p>}{sales.map((sale) => {
    const snapshot = sale.snapshot;
    const revision = sale.order?.termRevisions?.[0] ?? sale.termRevisions?.[0];
    const current = revision ? readOrderTerm(revision.snapshot).header : snapshot;
    const documents = [...new Map([...sale.documents, ...(sale.order?.documents ?? [])].map(document => [document.id, document])).values()].sort((a,b) => (b.termRevision?.number ?? 1) - (a.termRevision?.number ?? 1));
    const count = current?.installmentCount ?? sale.installmentCount;
    return <article className="panel" key={sale.id}><div className="section-heading"><h3>{admin ? <Link href={`/admin/vendas/${sale.id}`}>{saleCode(sale.number)}</Link> : saleCode(sale.number)}</h3><span className="badge badge-green">{sale.status === "COMPLETED" ? "Concluída" : sale.status === "CANCELLED" ? "Cancelada" : "Rascunho"}</span></div><p><strong>{snapshot?.equipmentName ?? "Registro legado sem snapshot"}</strong> · {formatDate(snapshot?.saleDate ?? sale.saleDate)}</p>{snapshot && <><p>{formatEquipmentIdentifier({ assetNumber: snapshot.equipmentAssetNumber, serialNumber: snapshot.equipmentSerial })}</p>{admin && <p>Comprador: {snapshot.collaboratorName}</p>}</>}<p>{formatMoney(snapshot?.totalValue ?? sale.totalValue)} · {paymentLabels[current?.paymentMethod ?? sale.paymentMethod]} · {sale.order ? "Item do pedido com termo compartilhado" : installmentDescription(count, current?.installmentValue ?? sale.installmentValue, current?.lastInstallmentValue)}</p><div className="document-actions">{documents.map((document) => <div className="row-actions" key={document.id}><a className="button button-soft" href={`/documentos/${document.id}`} target="_blank" rel="noopener noreferrer">{document.type === "PURCHASE_TERM" ? `Visualizar termo (${document.termRevision ? `v${document.termRevision.number}` : "original"})` : "Visualizar recibo"}</a><a className="text-button" href={`/documentos/${document.id}?download=1`}>Baixar PDF</a></div>)}</div></article>;
  })}</section>;
}
