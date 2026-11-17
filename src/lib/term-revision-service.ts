import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient, type SaleSnapshot } from "@prisma/client";
import { z } from "zod";
import { SaleError } from "./sale-service";
import { termRevisionSchema, revisionPaymentSchema, type RevisionPayment } from "./term-revision-validation";
import { type OrderTerm, freezeOrderTerm, readOrderTerm } from "./order-term";
import { revisionSchedule } from "./revision-schedule";
import { lockFinancialScope } from "./financial-version";
import type { DocumentStorage } from "./document-storage";
import type { TermRenderer, TermSnapshot } from "./term-pdf";
import { installmentPlan } from "./installments";
import { saleCode } from "./sale-utils";

const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const paymentOf = (header: TermSnapshot): RevisionPayment => ({ totalValue: header.totalValue.toFixed(2), installmentBalance: header.installmentBalance.toFixed(2), installmentCount: header.installmentCount, installmentValue: header.installmentValue.toFixed(2), firstInstallmentDate: header.firstInstallmentDate?.toISOString().slice(0,10) ?? "", paymentMethod: header.paymentMethod });
const canonicalPayment = (payment: RevisionPayment) => ({ ...payment, totalValue: new Prisma.Decimal(payment.totalValue).toFixed(2), installmentBalance: new Prisma.Decimal(payment.installmentBalance).toFixed(2), installmentValue: new Prisma.Decimal(payment.installmentValue).toFixed(2) });
function termSnapshot(snapshot: SaleSnapshot): TermSnapshot {
  const { id: _id, saleId: _saleId, createdAt: _createdAt, ...data } = snapshot;
  void _id; void _saleId; void _createdAt; return data;
}

export class TermRevisionService {
  constructor(private readonly db: PrismaClient, private readonly storage: DocumentStorage, private readonly renderer: TermRenderer, private readonly authorize: () => Promise<{ ownerId: string; id?: string }>) {}
  private async scope(tx: Prisma.TransactionClient, saleId: string) {
    const selected = await tx.sale.findUnique({ where: { id: saleId }, include: { snapshot: true, order: true, requestItem: { select: { request: { select: { number: true } } } } } });
    if (!selected || selected.status !== "COMPLETED" || !selected.snapshot) throw new SaleError("Somente vendas concluídas com snapshot podem ter o termo revisado.");
    const sales = selected.orderId ? await tx.sale.findMany({ where: { orderId: selected.orderId }, include: { snapshot: true }, orderBy: { number: "asc" } }) : [selected];
    if (sales.some(sale => sale.status !== "COMPLETED" || !sale.snapshot)) throw new SaleError("O pedido possui uma venda que não pode ser revisada.");
    const root = sales[0];
    const latest = await tx.termRevision.findFirst({ where: { saleId: root.id }, orderBy: { number: "desc" } });
    let term: OrderTerm;
    if (latest) term = readOrderTerm(latest.snapshot);
    else if (selected.order?.snapshot) term = readOrderTerm(selected.order.snapshot);
    else {
      const header = termSnapshot(selected.snapshot);
      term = { header, items: [header], termNumber: root.number, requestNumber: selected.requestItem?.request.number ?? 0, payment: { total: header.totalValue.toFixed(2), count: header.installmentCount, value: header.installmentValue.toFixed(2), lastValue: header.lastInstallmentValue?.toFixed(2) ?? null, rows: [] } };
    }
    const plans = await tx.salePaymentRevision.findMany({ where: { saleId: { in: sales.map(sale => sale.id) } }, orderBy: { version: "desc" }, select: { id: true, saleId: true } });
    const active = new Map<string, string>(); for (const plan of plans) if (!active.has(plan.saleId)) active.set(plan.saleId, plan.id);
    const payments = await tx.paymentInstallment.findMany({ where: { saleId: { in: sales.map(sale => sale.id) } } });
    return { selected, root, sales, latest, term, payments: payments.filter(payment => payment.planRevisionId === (active.get(payment.saleId) ?? null)) };
  }
  async options(rawId: unknown) {
    await this.authorize(); const saleId = z.string().min(1).max(100).parse(rawId);
    return this.db.$transaction(async tx => {
      const scope = await this.scope(tx, saleId);
      const people = await tx.authorizedPerson.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } });
      return { saleId, operationId: randomUUID(), baseRevisionId: scope.latest?.id ?? "", number: (scope.latest?.number ?? 1) + 1, termNumber: scope.term.termNumber, orderId: scope.selected.orderId, unitCount: scope.sales.length, payment: paymentOf(scope.term.header), representativeId: scope.latest?.representativeId ?? scope.root.representativeId ?? "", witnessId: scope.latest?.witnessId ?? scope.root.witnessId ?? "", people, paymentLocked: scope.payments.some(payment => payment.status === "PAID") };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
  async revise(input: unknown) {
    const actor = await this.authorize(), data = termRevisionSchema.parse(input);
    const inputHash = digest(data);
    const keys: string[] = [];
    try {
      return await this.db.$transaction(async tx => {
        if (!await lockFinancialScope(tx, data.saleId)) throw new SaleError("Venda não encontrada.");
        const scope = await this.scope(tx, data.saleId);
        await tx.$queryRaw`SELECT "id" FROM "Admin" WHERE "id"=${actor.ownerId} FOR SHARE`;
        const admin = await tx.admin.findFirst({ where: { id: actor.ownerId, active: true }, select: { name: true } });
        if (!admin) throw new SaleError("Seu acesso administrativo está inativo.");
        if (actor.id) {
          await tx.$queryRaw`SELECT "id" FROM "Session" WHERE "id"=${actor.id} FOR SHARE`;
          if (!await tx.session.findFirst({ where: { id: actor.id, role: "ADMIN", adminId: actor.ownerId, expiresAt: { gt: new Date() } } })) throw new SaleError("Sua sessão expirou. Entre novamente.");
        }
        const existing = await tx.termRevision.findUnique({ where: { id: data.operationId }, select: { id: true, inputHash: true, actorAdminId: true, saleId: true, number: true } });
        if (existing) {
          if (existing.inputHash !== inputHash || existing.actorAdminId !== actor.ownerId || existing.saleId !== scope.root.id) throw new SaleError("Identificador de revisão inválido. Recarregue a página.");
          return { saleId: data.saleId, revisionId: existing.id, number: existing.number };
        }
        if ((scope.latest?.id ?? "") !== data.baseRevisionId) throw new SaleError("O termo foi revisado por outro administrador. Recarregue a página antes de continuar.");
        for (const payment of [...scope.payments].sort((a,b) => a.id.localeCompare(b.id))) await tx.$queryRaw`SELECT "id" FROM "PaymentInstallment" WHERE "id"=${payment.id} FOR UPDATE`;
        const current = canonicalPayment(paymentOf(scope.term.header));
        const payment = canonicalPayment(revisionPaymentSchema.parse(data.payment ?? current));
        if (!new Prisma.Decimal(payment.totalValue).equals(scope.term.header.totalValue)) throw new SaleError("O valor total da venda não pode ser alterado na revisão do termo.");
        if (["CASH", "BANK_TRANSFER"].includes(payment.paymentMethod) && payment.paymentMethod !== current.paymentMethod) throw new SaleError("Selecione uma forma de pagamento disponível.");
        const paymentChanged = digest(payment) !== digest(current);
        if (paymentChanged && scope.payments.some(row => row.status === "PAID")) throw new SaleError("Há parcelas recebidas. Para corrigir o pagamento, reverta os recebimentos pelo fluxo auditado antes de revisar o termo. Os responsáveis ainda podem ser corrigidos.");
        for (const personId of [data.representativeId, data.witnessId].sort()) await tx.$queryRaw`SELECT "id" FROM "AuthorizedPerson" WHERE "id"=${personId} FOR SHARE`;
        const people = await tx.authorizedPerson.findMany({ where: { id: { in: [data.representativeId, data.witnessId] }, active: true } });
        if (people.length !== 2) throw new SaleError("Selecione representante e testemunha ativos e diferentes.");
        const representative = people.find(person => person.id === data.representativeId)!, witness = people.find(person => person.id === data.witnessId)!;
        const templateHash = await this.renderer.fingerprint(), number = (scope.latest?.number ?? 1) + 1, issuedAt = new Date();
        const schedule = revisionSchedule(payment, scope.term.header.saleDate.toISOString().slice(0,10), scope.sales.map(sale => sale.snapshot!.totalValue.toFixed(2)));
        const plan = payment.installmentCount ? installmentPlan(payment.installmentBalance, payment.installmentCount, payment.installmentValue) : null;
        const peopleSnapshot = { representativeName: representative.name, representativeCpf: representative.cpf, representativeRole: representative.role, witnessName: witness.name, witnessCpf: witness.cpf, legacyWitness2Name: null, legacyWitness2Cpf: null, termTemplateHash: templateHash };
        const term: OrderTerm = { ...scope.term,
          header: { ...scope.term.header, ...peopleSnapshot, installmentBalance: new Prisma.Decimal(payment.installmentBalance), installmentCount: payment.installmentCount, installmentValue: new Prisma.Decimal(payment.installmentValue), lastInstallmentValue: plan ? new Prisma.Decimal(plan.lastValue) : null, firstInstallmentDate: payment.firstInstallmentDate ? new Date(`${payment.firstInstallmentDate}T00:00:00Z`) : null, paymentMethod: payment.paymentMethod },
          items: scope.term.items.map((item, index) => {
            if (!paymentChanged) return { ...item, ...peopleSnapshot };
            const future = payment.installmentCount ? schedule.units[index].filter(row => row.number > 0) : [];
            const balance = future.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
            return { ...item, ...peopleSnapshot, paymentMethod: payment.paymentMethod, installmentBalance: balance, installmentCount: balance.gt(0) ? payment.installmentCount : 0, installmentValue: new Prisma.Decimal(balance.gt(0) ? future[0].amount : 0), lastInstallmentValue: balance.gt(0) ? new Prisma.Decimal(future.at(-1)!.amount) : null, firstInstallmentDate: balance.gt(0) ? new Date(`${payment.firstInstallmentDate}T00:00:00Z`) : null };
          }),
          payment: { total: payment.totalValue, count: payment.installmentCount, value: payment.installmentValue, lastValue: plan?.lastValue ?? null, rows: schedule.units.map(rows => rows.map(row => row.amount)) },
        };
        await tx.termRevision.create({ data: { id: data.operationId, saleId: scope.root.id, orderId: scope.selected.orderId, number, actorAdminId: actor.ownerId, actorName: admin.name, representativeId: representative.id, witnessId: witness.id, reason: data.reason, inputHash, snapshot: freezeOrderTerm(term), schedule: schedule.global as unknown as Prisma.InputJsonValue, paymentChanged, createdAt: issuedAt } });
        if (paymentChanged) for (const [index, sale] of scope.sales.entries()) {
          const revised = await tx.salePaymentRevision.create({ data: { saleId: sale.id, termRevisionId: data.operationId, version: number, paymentMethod: payment.paymentMethod, schedule: schedule.units[index] as unknown as Prisma.InputJsonValue } });
          await tx.paymentInstallment.createMany({ data: schedule.units[index].map(row => ({ saleId: sale.id, planRevisionId: revised.id, installmentNumber: row.number, dueDate: new Date(`${row.dueDate}T00:00:00Z`), amount: row.amount })) });
        }
        const bytes = await this.renderer.render(term.header, term.termNumber, scope.selected.orderId ? term.items : undefined, { version: number, issuedAt });
        if (bytes.length < 100 || bytes.subarray(0,5).toString() !== "%PDF-") throw new SaleError("Não foi possível gerar o PDF. Nenhuma revisão foi gravada.");
        const key = await this.storage.put(bytes); keys.push(key);
        await tx.saleDocument.create({ data: { saleId: scope.root.id, orderId: scope.selected.orderId, termRevisionId: data.operationId, type: "PURCHASE_TERM", storageKey: key, fileName: `termo-${saleCode(term.termNumber)}-v${number}.pdf`, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") } });
        return { saleId: data.saleId, revisionId: data.operationId, number };
      }, { timeout: 120000, maxWait: 15000 });
    } catch (error) {
      if (keys.length) try { const references = await this.db.saleDocument.findMany({ where: { storageKey: { in: keys } }, select: { storageKey: true } }); for (const key of keys) if (!references.some(row => row.storageKey === key)) await this.storage.remove(key); } catch { console.warn("Conciliação de PDFs da revisão pendente; arquivos preservados."); }
      throw error;
    }
  }
}
