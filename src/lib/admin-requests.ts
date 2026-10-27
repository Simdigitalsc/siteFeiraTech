import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";

const includeRequest = {
  collaborator: { select: { fullName: true, cpf: true, email: true, department: true, phone: true } },
  items: { include: { product: { select: { name: true } }, sales: { select: { id: true, number: true, status: true } } }, orderBy: { productId: "asc" as const } },
} satisfies Prisma.PurchaseRequestInclude;
const moneyTotal = (items: { quantity: number; unitPriceSnapshot: Prisma.Decimal }[]) => items.reduce((sum, item) => sum.plus(item.unitPriceSnapshot.times(item.quantity)), new Prisma.Decimal(0)).toFixed(2);
export class AdminRequestsService {
  constructor(private readonly db: PrismaClient, private readonly authorize: () => Promise<unknown>) {}
  async list(input: { q?: string; status?: string; page?: number }) {
    await this.authorize();
    const q = (input.q ?? "").trim().slice(0, 100);
    const code = /^(?:#?FT-)?(\d+)$/i.exec(q)?.[1];
    const numericCode = code && Number(code) <= 2147483647 ? Number(code) : undefined;
    const where: Prisma.PurchaseRequestWhereInput = {
      ...(["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(input.status ?? "") ? { status: input.status as "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" } : {}),
      ...(q ? { OR: [{ collaborator: { fullName: { contains: q, mode: "insensitive" } } }, ...(numericCode !== undefined ? [{ number: numericCode }] : [])] } : {}),
    };
    const count = await this.db.purchaseRequest.count({ where });
    const pages = Math.max(1, Math.ceil(count / 15));
    const page = Math.min(Math.max(Number.isSafeInteger(input.page) ? input.page! : 1, 1), pages);
    const requests = await this.db.purchaseRequest.findMany({ where, include: includeRequest, orderBy: { number: "desc" }, skip: (page - 1) * 15, take: 15 });
    return { page, pages, count, requests: requests.map((request) => ({ id: request.id, number: request.number, collaborator: request.collaborator.fullName, createdAt: request.createdAt, status: request.status, completedAt: request.completedAt, convertedQuantity: request.items.reduce((sum, item) => sum + item.sales.filter((sale) => sale.status === "COMPLETED").length, 0), itemCount: request.items.reduce((sum, item) => sum + item.quantity, 0), total: moneyTotal(request.items) })) };
  }
  async detail(input: unknown) {
    await this.authorize();
    const id = z.string().min(1).max(100).parse(input);
    const request = await this.db.purchaseRequest.findUnique({ where: { id }, include: includeRequest });
    return request ? { ...request, total: moneyTotal(request.items) } : null;
  }
  async changeStatus(input: unknown) {
    await this.authorize();
    const data = z.object({ id: z.string().min(1).max(100), status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]), version: z.iso.datetime() }).strict().parse(input);
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "PurchaseRequest" WHERE "id" = ${data.id} FOR UPDATE`;
      if (data.status !== "APPROVED" && await tx.saleConversion.count({ where: { confirmedAt: { not: null }, requestItem: { requestId: data.id } } })) throw new Error("A solicitação foi parcialmente ou totalmente convertida; seu status de aprovação deve ser preservado.");
      const result = await tx.purchaseRequest.updateMany({ where: { id: data.id, updatedAt: new Date(data.version) }, data: { status: data.status } });
      if (!result.count) throw new Error("A solicitação foi alterada ou removida. Recarregue a página antes de salvar.");
    });
  }
}
