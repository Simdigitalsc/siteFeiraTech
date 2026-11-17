import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { type DocumentStorage } from "./document-storage";
import { readOrderTerm } from "./order-term";

const documentSelect = { id: true, fileName: true, type: true, createdAt: true, termRevision: { select: { number: true } } } as const;
const revisionSelect = { id: true, number: true, snapshot: true, reason: true, actorName: true, createdAt: true, paymentChanged: true } as const;
const latestRevision = { orderBy: { number: "desc" as const }, take: 1, select: revisionSelect };
const includeSale = { snapshot: true, documents: { select: documentSelect, orderBy: { createdAt: "desc" as const } }, termRevisions: latestRevision, order: { select: { snapshot: true, documents: { select: documentSelect, orderBy: { createdAt: "desc" as const } }, termRevisions: latestRevision } }, requestItem: { select: { request: { select: { number: true } } } } } satisfies Prisma.SaleInclude;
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
    };
    if (methods.includes(filters.method ?? "")) {
      const candidates = await this.db.sale.findMany({ where, include: includeSale, orderBy: { number: "desc" } });
      const selected = candidates.filter(sale => {
        const revision = sale.order?.termRevisions[0] ?? sale.termRevisions[0];
        return (revision ? readOrderTerm(revision.snapshot).header.paymentMethod : sale.snapshot?.paymentMethod ?? sale.paymentMethod) === filters.method;
      });
      const count = selected.length, pages = Math.max(1, Math.ceil(count / 15)), page = Math.min(Math.max(Number.isSafeInteger(filters.page) ? filters.page! : 1, 1), pages);
      return { sales: selected.slice((page-1)*15,page*15).map(sale => ({ ...withOrderDocuments(sale), currentRevision: sale.order?.termRevisions[0] ?? sale.termRevisions[0] ?? null })), count, pages, page };
    }
    const count = await this.db.sale.count({ where }); const pages = Math.max(1, Math.ceil(count / 15)); const page = Math.min(Math.max(Number.isSafeInteger(filters.page) ? filters.page! : 1, 1), pages);
    const sales = await this.db.sale.findMany({ where, include: includeSale, orderBy: { number: "desc" }, skip: (page - 1) * 15, take: 15 });
    return { sales: sales.map(sale => ({ ...withOrderDocuments(sale), currentRevision: sale.order?.termRevisions[0] ?? sale.termRevisions[0] ?? null })), count, pages, page };
  }
  async detail(id: string) {
    await this.authorize(); const sale = await this.db.sale.findUnique({ where: { id }, include: includeSale });
    if (!sale) return null;
    const revisions = await this.db.termRevision.findMany({ where: sale.orderId ? { orderId: sale.orderId } : { saleId: sale.id }, orderBy: { number: "desc" }, select: { id: true, number: true, actorName: true, reason: true, createdAt: true, paymentChanged: true } });
    return { ...withOrderDocuments(sale), currentRevision: sale.order?.termRevisions[0] ?? sale.termRevisions[0] ?? null, revisions };
  }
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
