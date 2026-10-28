import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { dateSchema } from "./sale-validation";
import { saleCode } from "./sale-utils";
import { centsMoney, moneyCents } from "./installments";

export const financialLabels = { PAID: "Quitado", PARTIAL: "Parcial", OPEN: "Em aberto" } as const;
export type FinancialStatus = keyof typeof financialLabels;
const filterSchema = z.object({
  start: z.union([dateSchema, z.literal("")]).default(""), end: z.union([dateSchema, z.literal("")]).default(""),
  category: z.enum(["", "MONITOR", "DESKTOP", "CELLPHONE"]).default(""), product: z.string().max(100).default(""),
  method: z.enum(["", "PIX", "PAYROLL_DEDUCTION", "BOLETO", "OTHER"]).default(""),
  financial: z.enum(["", "PAID", "PARTIAL", "OPEN"]).default(""),
}).refine((v) => !v.start || !v.end || v.start <= v.end, "O início do período deve ser anterior ao fim.");
export type FinanceFilters = z.infer<typeof filterSchema>;
export function financeFilters(input: Record<string, unknown>): FinanceFilters {
  return filterSchema.parse(Object.fromEntries(["start", "end", "category", "product", "method", "financial"].map((key) => [key, typeof input[key] === "string" ? input[key] : ""])));
}
export function filterQuery(filters: FinanceFilters) { return new URLSearchParams(Object.entries(filters).filter(([,value]) => value)); }
const cents = (value: Prisma.Decimal) => moneyCents(value.toFixed(2))!;
export type FinanceRow = { id: string; code: string; date: string; collaboratorId: string; collaborator: string; productId: string; product: string; category: string; asset: string | null; serial: string | null; value: string; method: string; received: string; pending: string; financial: FinancialStatus };
export type ChartPoint = { label: string; quantity: number; value: string };
export type FinanceReport = { filters: FinanceFilters; generatedAt: string; company: string; rows: FinanceRow[]; totals: { sold: string; received: string; pending: string; equipment: number; buyers: number; average: string }; categories: ChartPoint[]; methods: ChartPoint[]; evolution: ChartPoint[]; forecast: ChartPoint[]; receipts: ChartPoint[]; ranking: ChartPoint[] };
export class FinanceError extends Error {}
export class FinanceService {
  constructor(private readonly db: PrismaClient, private readonly authorize: () => Promise<{ ownerId: string }>) {}
  async products() {
    await this.authorize();
    const plans = await this.db.saleFinancialPlan.findMany({ select: { productId: true, sale: { select: { snapshot: { select: { equipmentName: true } } } } }, orderBy: { createdAt: "desc" } });
    const products=new Map<string,{id:string;name:string}>();
    for(const plan of plans)if(!products.has(plan.productId))products.set(plan.productId,{id:plan.productId,name:plan.sale.snapshot?.equipmentName??"Equipamento legado"});
    return [...products.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }
  async receipts(saleId: string) {
    await this.authorize();
    return this.db.paymentInstallment.findMany({ where: { saleId }, include: { events: { include: { admin: { select: { name: true } } }, orderBy: { createdAt: "desc" } } }, orderBy: { installmentNumber: "asc" } });
  }
  async changeReceipt(input: unknown) {
    const { ownerId } = await this.authorize();
    const data = z.object({ id: z.string().min(1).max(100), action: z.enum(["PAY", "REVERSE"]), confirmed: z.literal(true), version: z.iso.datetime(), reason: z.string().trim().max(500).default("") }).strict().parse(input);
    if (data.action === "REVERSE" && data.reason.length < 5) throw new FinanceError("Informe o motivo da reversão com pelo menos 5 caracteres.");
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Admin" WHERE "id" = ${ownerId} AND "active" FOR SHARE`;
      if (!await tx.admin.findFirst({ where: { id: ownerId, active: true } })) throw new FinanceError("Acesso administrativo inativo.");
      await tx.$queryRaw`SELECT "id" FROM "PaymentInstallment" WHERE "id" = ${data.id} FOR UPDATE`;
      const payment = await tx.paymentInstallment.findUnique({ where: { id: data.id }, include: { sale: { select: { status: true } } } });
      if (!payment || payment.sale.status !== "COMPLETED") throw new FinanceError("Recebimento não encontrado para uma venda válida.");
      if (payment.updatedAt.toISOString() !== data.version) throw new FinanceError("O recebimento foi alterado. Recarregue a página antes de confirmar.");
      const expected = data.action === "PAY" ? "PENDING" : "PAID";
      if (payment.status !== expected) throw new FinanceError("Esta ação já foi realizada ou não é permitida para a parcela.");
      await tx.$queryRaw`SELECT set_config('app.receipt_admin', ${ownerId}, true), set_config('app.receipt_reason', ${data.reason}, true)`;
      await tx.paymentInstallment.update({ where: { id: data.id }, data: { status: data.action === "PAY" ? "PAID" : "PENDING", paidAt: data.action === "PAY" ? new Date() : null } });
      return { saleId: payment.saleId };
    });
  }
  async report(input: Record<string, unknown>): Promise<FinanceReport> {
    await this.authorize(); const filters = financeFilters(input);
    const where: Prisma.SaleWhereInput = { status: "COMPLETED", snapshot: { isNot: null }, equipmentUnit: { status: "SOLD" },
      ...(filters.start || filters.end ? { saleDate: { ...(filters.start ? { gte: new Date(`${filters.start}T00:00:00Z`) } : {}), ...(filters.end ? { lt: new Date(new Date(`${filters.end}T00:00:00Z`).getTime() + 86400000) } : {}) } } : {}),
      ...(filters.category || filters.product ? { financialPlan: { ...(filters.category ? { category: filters.category } : {}), ...(filters.product ? { productId: filters.product } : {}) } } : {}),
      ...(filters.method ? { paymentMethod: filters.method === "OTHER" ? { in: ["OTHER", "CASH", "BANK_TRANSFER"] } : filters.method } : {}),
      ...(filters.financial === "PAID" ? { installments: { some: { status: "PAID" }, none: { status: "PENDING" } } } : {}),
      ...(filters.financial === "OPEN" ? { installments: { some: { status: "PENDING" }, none: { status: "PAID" } } } : {}),
      ...(filters.financial === "PARTIAL" ? { AND: [{ installments: { some: { status: "PAID" } } }, { installments: { some: { status: "PENDING" } } }] } : {}),
    };
    const { sales, settings } = await this.db.$transaction(async (tx) => ({ sales: await tx.sale.findMany({ where, include: { snapshot: true, financialPlan: true, installments: true }, orderBy: [{ saleDate: "desc" }, { number: "desc" }] }), settings: await tx.settings.findUnique({ where: { id: "fair" }, select: { companyName: true } }) }), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    let sold = BigInt(0), received = BigInt(0), pending = BigInt(0);
    const buyers = new Set<string>();
    const category = new Map<string, { quantity: number; value: bigint }>(), method = new Map<string, { quantity: number; value: bigint }>(), days = new Map<string, { quantity: number; value: bigint }>(), forecast = new Map<string, { quantity: number; value: bigint }>(), receipts = new Map<string, { quantity: number; value: bigint }>(), ranking = new Map<string, { label: string; quantity: number; value: bigint }>();
    const add = (map: Map<string, { quantity: number; value: bigint }>, key: string, value: bigint) => { const old = map.get(key) ?? { quantity: 0, value: BigInt(0) }; map.set(key, { quantity: old.quantity + 1, value: old.value + value }); };
    const rows: FinanceRow[] = sales.map((sale) => {
      const snap = sale.snapshot!, plan = sale.financialPlan;
      if (!plan || !sale.installments.length) throw new FinanceError("Há venda sem plano financeiro. Verifique as migrations antes de emitir o relatório.");
      const active = sale.installments.filter((p) => p.status !== "CANCELLED");
      const paid = active.filter((p) => p.status === "PAID"); const open = active.filter((p) => p.status === "PENDING");
      const value = cents(snap.totalValue), paidValue = paid.reduce((sum,p) => sum + cents(p.amount), BigInt(0)), pendingValue = open.reduce((sum,p) => sum + cents(p.amount), BigInt(0));
      if (value !== paidValue + pendingValue) throw new FinanceError("O plano financeiro não fecha o valor vendido. Revise a integridade antes de emitir o relatório.");
      sold += value; received += paidValue; pending += pendingValue; buyers.add(sale.collaboratorId);
      add(category, plan.category, value); add(method, ["CASH", "BANK_TRANSFER"].includes(snap.paymentMethod) ? "OTHER" : snap.paymentMethod, value);
      const date = snap.saleDate.toISOString().slice(0,10); add(days, date, value);
      for (const p of open) add(forecast, p.dueDate.toISOString().slice(0,7), cents(p.amount));
      for (const p of paid) { const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "America/Sao_Paulo" }).formatToParts(p.paidAt!); add(receipts, `${parts.find((p) => p.type === "year")!.value}-${parts.find((p) => p.type === "month")!.value}`, cents(p.amount)); }
      const rank = ranking.get(plan.productId) ?? { label: snap.equipmentName, quantity: 0, value: BigInt(0) }; ranking.set(plan.productId, { ...rank, quantity: rank.quantity + 1, value: rank.value + value });
      return { id: sale.id, code: saleCode(sale.number), date, collaboratorId: sale.collaboratorId, collaborator: snap.collaboratorName, productId: plan.productId, product: snap.equipmentName, category: plan.category, asset: snap.equipmentAssetNumber, serial: snap.equipmentSerial, value: centsMoney(value), method: snap.paymentMethod, received: centsMoney(paidValue), pending: centsMoney(pendingValue), financial: !open.length && paid.length ? "PAID" : paid.length && open.length ? "PARTIAL" : "OPEN" };
    });
    const points = (map: Map<string, { quantity: number; value: bigint }>) => [...map.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([label,v]) => ({ label, quantity: v.quantity, value: centsMoney(v.value) }));
    const average = sales.length ? (sold + BigInt(Math.floor(sales.length / 2))) / BigInt(sales.length) : BigInt(0);
    return { filters, company: settings?.companyName ?? "Feira Tech", generatedAt: new Date().toISOString(), rows, totals: { sold: centsMoney(sold), received: centsMoney(received), pending: centsMoney(pending), equipment: rows.length, buyers: buyers.size, average: centsMoney(average) }, categories: points(category), methods: points(method), evolution: points(days), forecast: points(forecast), receipts: points(receipts), ranking: [...ranking.values()].sort((a,b) => b.quantity - a.quantity || a.label.localeCompare(b.label)).slice(0,10).map((v) => ({ label: v.label, quantity: v.quantity, value: centsMoney(v.value) })) };
  }
}
