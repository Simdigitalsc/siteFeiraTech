import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { type DocumentStorage } from "./document-storage";

const documentSelect = { id: true, fileName: true, type: true, createdAt: true } as const;
const includeSale = { snapshot: true, documents: { select: documentSelect }, order: { select: { snapshot: true, documents: { select: documentSelect } } }, requestItem: { select: { request: { select: { number: true } } } } } satisfies Prisma.SaleInclude;
export function withOrderDocuments<T extends { documents: { id: string }[]; order: { documents: { id: string }[] } | null }>(sale: T): T {
  const documents = [...sale.documents];
  for (const document of sale.order?.documents ?? []) if (!documents.some(existing => existing.id === document.id)) documents.push(document);
  return { ...sale, documents };
}
export class SaleQueries {
  constructor(private readonly db: PrismaClient, private readonly authorize: () => Promise<unknown>) {}
  async list(filters: { q?: string; collaborator?: string; product?: string; date?: string; method?: string; page?: number }) {
    await this.authorize();
    const text = (value?: string) => value?.trim().slice(0, 100) ?? "";
    const code = /^(?:FTV-)?(\d+)$/i.exec(text(filters.q));
    const number = code && Number(code[1]) <= 2147483647 ? Number(code[1]) : undefined;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(filters.date ?? "") ? new Date(`${filters.date}T00:00:00Z`) : null;
    const methods = ["PIX", "PAYROLL_DEDUCTION", "BOLETO", "OTHER", "CASH", "BANK_TRANSFER"];
    const where: Prisma.SaleWhereInput = {
      ...(number !== undefined ? { number } : {}),
      ...(text(filters.collaborator) ? { snapshot: { collaboratorName: { contains: text(filters.collaborator), mode: "insensitive" } } } : {}),
      ...(text(filters.product) ? { snapshot: { ...(text(filters.collaborator) ? { collaboratorName: { contains: text(filters.collaborator), mode: "insensitive" } } : {}), equipmentName: { contains: text(filters.product), mode: "insensitive" } } } : {}),
      ...(date && !Number.isNaN(date.getTime()) ? { saleDate: { gte: date, lt: new Date(date.getTime() + 86400000) } } : {}),
      ...(methods.includes(filters.method ?? "") ? { paymentMethod: filters.method as Prisma.EnumPaymentMethodFilter["equals"] } : {}),
    };
    const count = await this.db.sale.count({ where }); const pages = Math.max(1, Math.ceil(count / 15)); const page = Math.min(Math.max(Number.isSafeInteger(filters.page) ? filters.page! : 1, 1), pages);
    const sales = await this.db.sale.findMany({ where, include: includeSale, orderBy: { number: "desc" }, skip: (page - 1) * 15, take: 15 });
    return { sales: sales.map(withOrderDocuments), count, pages, page };
  }
  async detail(id: string) { await this.authorize(); const sale = await this.db.sale.findUnique({ where: { id }, include: includeSale }); return sale ? withOrderDocuments(sale) : null; }
}

export type DocumentActor = { role: "ADMIN" | "COLLABORATOR"; ownerId: string };
export class PrivateDocuments {
  constructor(private readonly db: PrismaClient, private readonly storage: DocumentStorage, private readonly authorize: () => Promise<DocumentActor | null>) {}
  async read(id: string) {
    const actor = await this.authorize(); if (!actor) return null;
    const user = actor.role === "ADMIN" ? await this.db.admin.findUnique({ where: { id: actor.ownerId }, select: { active: true } }) : await this.db.collaborator.findUnique({ where: { id: actor.ownerId }, select: { active: true } });
    if (!user?.active) return null;
    const document = await this.db.saleDocument.findFirst({ where: { id, ...(actor.role === "COLLABORATOR" ? { sale: { collaboratorId: actor.ownerId } } : {}) }, select: { storageKey: true, fileName: true, sha256: true, sizeBytes: true } });
    if (!document) return null;
    const bytes = await this.storage.read(document.storageKey);
    if (bytes.length !== document.sizeBytes || bytes.subarray(0, 5).toString() !== "%PDF-" || createHash("sha256").update(bytes).digest("hex") !== document.sha256) throw new Error("Documento indisponível: verifique a integridade no armazenamento privado.");
    return { bytes, fileName: document.fileName };
  }
}
