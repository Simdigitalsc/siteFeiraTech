import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/catalog";
import { formatEquipmentIdentifier } from "@/lib/equipment";
export default async function CollaboratorHistory({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const collaborator = await db.collaborator.findUnique({ where: { id }, select: { fullName: true, department: true, sales: { include: { snapshot: true, documents: { select: { id: true, type: true, fileName: true } } }, orderBy: { saleDate: "desc" } } } });
  if (!collaborator) notFound();
  return <><h1>{collaborator.fullName}</h1><p className="muted">{collaborator.department} · Histórico de compras e documentos</p><div className="notice">O fluxo futuro “Gerar termo” começará neste histórico. A emissão de PDFs ainda não está habilitada.</div>{collaborator.sales.length === 0 && <div className="panel">Nenhuma compra registrada.</div>}{collaborator.sales.map((sale) => <article className="panel" key={sale.id}><h2>{sale.snapshot?.equipmentName ?? "Venda em preparação"}</h2><p>Identificador: {sale.snapshot ? formatEquipmentIdentifier({assetNumber: sale.snapshot.equipmentAssetNumber, serialNumber: sale.snapshot.equipmentSerial}) : "Aguardando snapshot"}</p><p>Valor: {formatMoney(sale.snapshot?.totalValue ?? sale.totalValue)}</p><p>{sale.saleDate.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p><ul>{sale.documents.map((d) => <li key={d.id}>{d.type === "PURCHASE_TERM" ? "Termo de compra" : "Recibo de entrega"}: {d.fileName}</li>)}</ul></article>)}</>;
}
