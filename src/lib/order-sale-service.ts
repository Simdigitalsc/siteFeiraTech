import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { orderSaleSchema, type OrderSaleInput } from "./order-sale-validation";
import { orderPayment } from "./order-payment";
import { SaleError } from "./sale-service";
import type { DocumentStorage } from "./document-storage";
import type { TermRenderer, TermSnapshot } from "./term-pdf";
import { freezeOrderTerm, readOrderTerm, type OrderTerm } from "./order-term";
import { saleCode } from "./sale-utils";

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const requestInclude = { collaborator: { select: { id: true, fullName: true, cpf: true, active: true } }, items: { include: { product: { select: { name: true, brand: true, model: true } }, _count: { select: { sales: true } } }, orderBy: { id: "asc" as const } } } satisfies Prisma.PurchaseRequestInclude;

export class OrderSaleService {
  constructor(private readonly db: PrismaClient, private readonly storage: DocumentStorage, private readonly renderer: TermRenderer, private readonly authorize: () => Promise<{ ownerId: string }>) {}
  async options(rawId: unknown) {
    await this.authorize();
    const request = await this.db.purchaseRequest.findUnique({ where: { id: z.string().min(1).max(100).parse(rawId) }, include: requestInclude });
    if (!request) throw new SaleError("Solicitação não encontrada.");
    if (request.status !== "APPROVED") throw new SaleError("Somente solicitações aprovadas podem ser convertidas em venda.");
    if (request.items.some(item => item._count.sales)) throw new SaleError("Este pedido já possui vendas. O histórico existente foi preservado; não é possível converter o pedido inteiro novamente.");
    const [units, people] = await Promise.all([
      this.db.equipmentUnit.findMany({ where: { productId: { in: request.items.map(item => item.productId) }, status: "AVAILABLE" }, orderBy: { id: "asc" } }),
      this.db.authorizedPerson.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    ]);
    return { request, units, people };
  }
  private async source(tx: Prisma.TransactionClient, data: OrderSaleInput) {
    const request = await tx.purchaseRequest.findUnique({ where: { id: data.requestId }, include: requestInclude });
    if (!request || request.status !== "APPROVED") throw new SaleError("A solicitação deve estar aprovada.");
    if (!request.collaborator.active) throw new SaleError("O colaborador está inativo.");
    if (request.completedAt || request.items.some(item => item._count.sales)) throw new SaleError("Este pedido já possui vendas. Nenhuma unidade foi vendida novamente.");
    if (!request.items.length || data.units.length !== request.items.reduce((sum, item) => sum + item.quantity, 0) || request.items.some(item => data.units.filter(unit => unit.requestItemId === item.id).length !== item.quantity)) throw new SaleError("Selecione todas as unidades de todos os itens do pedido, nas quantidades solicitadas.");
    const [units, people, company] = await Promise.all([
      tx.equipmentUnit.findMany({ where: { id: { in: data.units.map(unit => unit.equipmentUnitId) } }, include: { product: { select: { name: true, brand: true, model: true } } }, orderBy: { id: "asc" } }),
      tx.authorizedPerson.findMany({ where: { id: { in: [data.representativeId, data.witnessId] }, active: true }, orderBy: { id: "asc" } }),
      tx.settings.findUnique({ where: { id: "fair" }, select: { companyName: true, companyDocument: true, companyCity: true, companyState: true } }),
    ]);
    if (units.length !== data.units.length || data.units.some(selection => {
      const unit = units.find(unit => unit.id === selection.equipmentUnitId), item = request.items.find(item => item.id === selection.requestItemId);
      return !unit || !item || unit.status !== "AVAILABLE" || unit.productId !== item.productId;
    })) throw new SaleError("Uma unidade não está mais disponível ou não pertence ao produto solicitado.");
    if (people.length !== 2) throw new SaleError("Selecione representante e testemunha ativos e diferentes.");
    if (!company || !company.companyName.trim() || !company.companyCity.trim() || !company.companyState.trim()) throw new SaleError("Complete os dados da empresa nas configurações.");
    return { request, units, people, company };
  }
  private term(data: OrderSaleInput, source: Awaited<ReturnType<OrderSaleService["source"]>>, templateHash: string, termNumber = 0): OrderTerm {
    const payment = orderPayment(data.units.map(unit => unit.totalValue), data.installmentCount);
    const representative = source.people.find(person => person.id === data.representativeId)!, witness = source.people.find(person => person.id === data.witnessId)!;
    const items: TermSnapshot[] = data.units.map((selection, index) => {
      const unit = source.units.find(unit => unit.id === selection.equipmentUnitId)!;
      const parcelled = data.installmentCount > 0 && new Prisma.Decimal(selection.totalValue).gt(0);
      return {
        version: 3, collaboratorName: source.request.collaborator.fullName, collaboratorCpf: source.request.collaborator.cpf,
        equipmentName: unit.product.name, equipmentBrand: unit.product.brand, equipmentModel: unit.product.model,
        equipmentSerial: unit.serialNumber, equipmentAssetNumber: unit.assetNumber, equipmentAccessories: unit.accessories,
        equipmentCondition: unit.condition, equipmentOperatingCondition: unit.operatingCondition, equipmentDefects: unit.knownDefects,
        representativeName: representative.name, representativeCpf: representative.cpf, representativeRole: representative.role,
        witnessName: witness.name, witnessCpf: witness.cpf, legacyWitness2Name: null, legacyWitness2Cpf: null,
        totalValue: new Prisma.Decimal(selection.totalValue), installmentBalance: new Prisma.Decimal(parcelled ? selection.totalValue : "0"),
        installmentCount: parcelled ? data.installmentCount : 0, installmentValue: new Prisma.Decimal(parcelled ? payment.rows[index][0] : "0"),
        lastInstallmentValue: parcelled ? new Prisma.Decimal(payment.rows[index].at(-1)!) : null,
        firstInstallmentDate: parcelled ? new Date(`${data.firstInstallmentDate}T00:00:00Z`) : null,
        paymentMethod: data.paymentMethod, saleDate: new Date(`${data.saleDate}T12:00:00Z`), ...source.company, termTemplateHash: templateHash,
      };
    });
    const header: TermSnapshot = { ...items[0], totalValue: new Prisma.Decimal(payment.total), installmentBalance: new Prisma.Decimal(data.installmentCount ? payment.total : 0), installmentCount: data.installmentCount, installmentValue: new Prisma.Decimal(payment.value), lastInstallmentValue: payment.lastValue ? new Prisma.Decimal(payment.lastValue) : null, firstInstallmentDate: data.installmentCount ? new Date(`${data.firstInstallmentDate}T00:00:00Z`) : null };
    return { header, items, requestNumber: source.request.number, termNumber, payment };
  }
  async prepare(input: unknown) {
    const { ownerId } = await this.authorize(), data = orderSaleSchema.parse(input), templateHash = await this.renderer.fingerprint();
    return this.db.$transaction(async tx => {
      const source = await this.source(tx, data), term = this.term(data, source, templateHash);
      return tx.saleOrder.create({ data: { requestId: data.requestId, adminId: ownerId, input: { selection: data, allocation: term.payment.rows } as unknown as Prisma.InputJsonValue, sourceHash: hash({ data, source, templateHash }), expiresAt: new Date(Date.now() + 900000) }, select: { id: true } });
    });
  }
  async review(rawId: unknown) {
    const { ownerId } = await this.authorize();
    const order = await this.db.saleOrder.findFirst({ where: { id: z.uuid().parse(rawId), adminId: ownerId }, include: { sales: { select: { id: true, number: true } } } });
    if (!order) throw new SaleError("Conferência não encontrada.");
    if (order.confirmedAt) return { order, confirmed: true, term: readOrderTerm(order.snapshot!) };
    if (order.expiresAt <= new Date()) throw new SaleError("A conferência expirou. Revise novamente.");
    const data = orderSaleSchema.parse((order.input as Prisma.JsonObject).selection), templateHash = await this.renderer.fingerprint();
    return this.db.$transaction(async tx => {
      const source = await this.source(tx, data);
      if (order.sourceHash !== hash({ data, source, templateHash })) throw new SaleError("Os dados foram alterados. Refaça a conferência do pedido.");
      return { order, confirmed: false, term: this.term(data, source, templateHash) };
    });
  }
  async confirm(rawId: unknown) {
    const { ownerId } = await this.authorize(), id = z.uuid().parse(rawId);
    for (let attempt = 0; ; attempt++) {
      const keys: string[] = [];
      try {
        return await this.db.$transaction(async tx => {
          await tx.$queryRaw`SELECT "id" FROM "SaleOrder" WHERE "id"=${id} FOR UPDATE`;
          const order = await tx.saleOrder.findFirst({ where: { id, adminId: ownerId }, include: { sales: { select: { id: true, number: true }, orderBy: { number: "asc" } } } });
          if (!order) throw new SaleError("Conferência não encontrada.");
          if (order.confirmedAt) return order.sales;
          if (order.expiresAt <= new Date()) throw new SaleError("A conferência expirou. Revise novamente.");
          const data = orderSaleSchema.parse((order.input as Prisma.JsonObject).selection);
          await tx.$queryRaw`SELECT "id" FROM "PurchaseRequest" WHERE "id"=${data.requestId} FOR UPDATE`;
          for (const itemId of [...new Set(data.units.map(unit => unit.requestItemId))].sort()) await tx.$queryRaw`SELECT "id" FROM "PurchaseRequestItem" WHERE "id"=${itemId} FOR UPDATE`;
          for (const unitId of data.units.map(unit => unit.equipmentUnitId).sort()) await tx.$queryRaw`SELECT "id" FROM "EquipmentUnit" WHERE "id"=${unitId} FOR UPDATE`;
          const request = await tx.purchaseRequest.findUniqueOrThrow({ where: { id: data.requestId }, select: { collaboratorId: true } });
          await tx.$queryRaw`SELECT "id" FROM "Collaborator" WHERE "id"=${request.collaboratorId} FOR SHARE`;
          for (const personId of [data.representativeId, data.witnessId].sort()) await tx.$queryRaw`SELECT "id" FROM "AuthorizedPerson" WHERE "id"=${personId} FOR SHARE`;
          await tx.$queryRaw`SELECT "id" FROM "Admin" WHERE "id"=${ownerId} FOR SHARE`;
          if (!await tx.admin.findFirst({ where: { id: ownerId, active: true } })) throw new SaleError("Seu acesso administrativo está inativo.");
          const source = await this.source(tx, data), templateHash = await this.renderer.fingerprint();
          if (order.sourceHash !== hash({ data, source, templateHash })) throw new SaleError("Os dados foram alterados. Refaça a conferência do pedido.");
          const term = this.term(data, source, templateHash), sales = [];
          const conversions = new Map<string, string>();
          for (const item of source.request.items) {
            const conversion = await tx.saleConversion.create({ data: { requestItemId: item.id, adminId: ownerId, input: { orderId: id }, sourceHash: order.sourceHash, expiresAt: order.expiresAt, confirmedAt: new Date() } });
            conversions.set(item.id, conversion.id);
          }
          const indices = new Map<string, number>();
          for (const [index, selection] of data.units.entries()) {
            const snapshot = term.items[index], slot = (indices.get(selection.requestItemId) ?? 0) + 1; indices.set(selection.requestItemId, slot);
            const sale = await tx.sale.create({ data: {
              orderId: id, collaboratorId: source.request.collaboratorId, equipmentUnitId: selection.equipmentUnitId,
              requestItemId: selection.requestItemId, requestUnitIndex: slot, conversionId: conversions.get(selection.requestItemId)!,
              totalValue: snapshot.totalValue, installmentBalance: snapshot.installmentBalance, installmentCount: snapshot.installmentCount, installmentValue: snapshot.installmentValue, lastInstallmentValue: snapshot.lastInstallmentValue,
              firstInstallmentDate: snapshot.firstInstallmentDate, paymentMethod: snapshot.paymentMethod, saleDate: snapshot.saleDate, status: "COMPLETED", representativeId: data.representativeId, witnessId: data.witnessId,
            }, select: { id: true, number: true } });
            await tx.saleSnapshot.create({ data: { ...snapshot, saleId: sale.id } });
            const changed = await tx.equipmentUnit.updateMany({ where: { id: selection.equipmentUnitId, status: "AVAILABLE" }, data: { status: "SOLD" } });
            if (changed.count !== 1) throw new SaleError("Uma unidade não está mais disponível. Nenhuma venda foi concluída.");
            sales.push(sale);
          }
          term.termNumber = sales[0].number;
          const pdf = await this.renderer.render(term.header, term.termNumber, term.items);
          if (pdf.length < 100 || pdf.subarray(0, 5).toString() !== "%PDF-") throw new SaleError("Falha na geração do termo. Nenhuma venda foi concluída.");
          const key = await this.storage.put(pdf); keys.push(key);
          await tx.saleDocument.create({ data: { saleId: sales[0].id, orderId: id, type: "PURCHASE_TERM", storageKey: key, fileName: `termo-pedido-${saleCode(term.termNumber)}.pdf`, sizeBytes: pdf.length, sha256: createHash("sha256").update(pdf).digest("hex") } });
          await tx.saleOrder.update({ where: { id }, data: { snapshot: freezeOrderTerm(term), confirmedAt: new Date() } });
          await tx.purchaseRequest.update({ where: { id: data.requestId }, data: { completedAt: new Date() } });
          return sales;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120000, maxWait: 15000 });
      } catch (error) {
        try {
          const referenced = await this.db.saleDocument.findMany({ where: { storageKey: { in: keys } }, select: { storageKey: true } });
          for (const key of keys) if (!referenced.some(doc => doc.storageKey === key)) await this.storage.remove(key);
        } catch { console.warn("Conciliação do armazenamento privado pendente; arquivos preservados."); }
        const conflict = error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))));
        if (conflict && attempt < 2) continue;
        if (conflict) throw new SaleError("Outra operação alterou a disponibilidade. Recarregue o pedido e confira se cada unidade ainda está disponível.");
        throw error;
      }
    }
  }
}
