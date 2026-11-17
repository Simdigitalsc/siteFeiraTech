import type { Prisma } from "@prisma/client";

// Revisão do termo e recebimento disputam o mesmo lock, inclusive em pedidos agrupados.
export async function lockFinancialScope(tx: Prisma.TransactionClient, saleId: string) {
  const sale = await tx.sale.findUnique({ where: { id: saleId }, select: { orderId: true } });
  if (!sale) return false;
  if (sale.orderId) await tx.$queryRaw`SELECT "id" FROM "SaleOrder" WHERE "id"=${sale.orderId} FOR UPDATE`;
  else await tx.$queryRaw`SELECT "id" FROM "Sale" WHERE "id"=${saleId} FOR UPDATE`;
  return true;
}
export async function activePaymentRevision(tx: Prisma.TransactionClient, saleId: string) {
  return (await tx.salePaymentRevision.findFirst({ where: { saleId }, orderBy: { version: "desc" }, select: { id: true } }))?.id ?? null;
}
