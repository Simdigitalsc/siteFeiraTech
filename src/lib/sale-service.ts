import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { conversionSchema, type ConversionInput, saleCode } from "./sale-validation";
import { type DocumentStorage } from "./document-storage";
import { type TermRenderer, type TermSnapshot } from "./term-pdf";
import { installmentPlan } from "./installments";

export class SaleError extends Error {}
const idSchema = z.string().min(1).max(100);
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const profile = { id: true, fullName: true, cpf: true, email: true, department: true, phone: true, active: true } satisfies Prisma.CollaboratorSelect;

export class SaleService {
  constructor(private readonly db: PrismaClient, private readonly storage: DocumentStorage, private readonly renderer: TermRenderer, private readonly authorize: () => Promise<{ ownerId: string }>) {}
  async options(rawId: unknown) {
    await this.authorize(); const id = idSchema.parse(rawId);
    const item = await this.db.purchaseRequestItem.findUnique({ where: { id }, include: { request: { include: { collaborator: { select: profile } } }, product: { select: { name: true, brand: true, model: true } }, _count: { select: { sales: true } } } });
    if (!item) throw new SaleError("Item da solicitação não encontrado.");
    if (item.request.status !== "APPROVED") throw new SaleError("Somente solicitações aprovadas podem ser convertidas em venda.");
    if (item._count.sales) throw new SaleError("Este item da solicitação já foi convertido.");
    const [units, people] = await Promise.all([
      this.db.equipmentUnit.findMany({ where: { productId: item.productId, status: "AVAILABLE" }, orderBy: { createdAt: "asc" } }),
      this.db.authorizedPerson.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    ]);
    return { item, units, people };
  }
  private async source(tx: Prisma.TransactionClient, data: ConversionInput) {
    const item = await tx.purchaseRequestItem.findUnique({ where: { id: data.requestItemId }, include: { request: { include: { collaborator: { select: profile } } }, _count: { select: { sales: true } } } });
    if (!item) throw new SaleError("Item da solicitação não encontrado.");
    if (item.request.status !== "APPROVED") throw new SaleError("Somente solicitações aprovadas podem ser convertidas em venda.");
    if (item._count.sales) throw new SaleError("Este item da solicitação já foi convertido.");
    if (!item.request.collaborator.active) throw new SaleError("O colaborador está inativo. Nenhuma venda foi realizada.");
    if (data.units.length !== item.quantity) throw new SaleError(`Selecione exatamente ${item.quantity} unidades físicas distintas para este item.`);
    const [units, people, company] = await Promise.all([
      tx.equipmentUnit.findMany({ where: { id: { in: data.units.map((unit) => unit.equipmentUnitId) } }, include: { product: { select: { name: true, brand: true, model: true } } }, orderBy: { id: "asc" } }),
      tx.authorizedPerson.findMany({ where: { id: { in: [data.representativeId, data.witnessId] }, active: true }, orderBy: { id: "asc" } }),
      tx.settings.findUnique({ where: { id: "fair" }, select: { companyName: true, companyDocument: true, companyCity: true, companyState: true } }),
    ]);
    if (units.length !== item.quantity || units.some((unit) => unit.status !== "AVAILABLE" || unit.productId !== item.productId)) throw new SaleError("Esta unidade não está mais disponível ou não pertence ao produto solicitado.");
    if (people.length !== 2) throw new SaleError("Selecione duas pessoas ativas e diferentes: representante e testemunha.");
    if (!company || [company.companyName, company.companyCity, company.companyState].some((value) => !value.trim())) throw new SaleError("Complete o nome, a cidade e o estado da empresa nas configurações antes de emitir o termo.");
    return { item, units, people, company };
  }
  private snapshot(data: ConversionInput, source: Awaited<ReturnType<SaleService["source"]>>, index: number, templateHash: string): TermSnapshot {
    const selected = data.units[index]; const unit = source.units.find((item) => item.id === selected.equipmentUnitId)!;
    const representative = source.people.find((person) => person.id === data.representativeId)!;
    const witness = source.people.find((person) => person.id === data.witnessId)!;
    const payment = selected.payment;
    return {
      version: 2, collaboratorName: source.item.request.collaborator.fullName, collaboratorCpf: source.item.request.collaborator.cpf,
      equipmentName: unit.product.name, equipmentBrand: unit.product.brand, equipmentModel: unit.product.model,
      equipmentSerial: unit.serialNumber, equipmentAssetNumber: unit.assetNumber, equipmentAccessories: unit.accessories,
      equipmentCondition: unit.condition, equipmentOperatingCondition: unit.operatingCondition, equipmentDefects: unit.knownDefects,
      representativeName: representative.name, representativeCpf: representative.cpf, representativeRole: representative.role,
      witnessName: witness.name, witnessCpf: witness.cpf, legacyWitness2Name: null, legacyWitness2Cpf: null,
      totalValue: new Prisma.Decimal(payment.totalValue), installmentBalance: new Prisma.Decimal(payment.installmentBalance), installmentCount: payment.installmentCount,
      installmentValue: new Prisma.Decimal(payment.installmentValue), firstInstallmentDate: payment.firstInstallmentDate ? new Date(`${payment.firstInstallmentDate}T00:00:00Z`) : null,
      lastInstallmentValue: Number(payment.installmentBalance) > 0 ? new Prisma.Decimal(installmentPlan(payment.installmentBalance, payment.installmentCount, payment.installmentValue)!.lastValue) : null,
      paymentMethod: payment.paymentMethod, saleDate: new Date(`${data.saleDate}T12:00:00Z`),
      ...source.company, termTemplateHash: templateHash,
    };
  }
  async prepare(input: unknown) {
    const { ownerId } = await this.authorize(); const data = conversionSchema.parse(input);
    const templateHash = await this.renderer.fingerprint();
    return this.db.$transaction(async (tx) => {
      const source = await this.source(tx, data);
      const conversion = await tx.saleConversion.create({ data: { requestItemId: data.requestItemId, adminId: ownerId, input: data as unknown as Prisma.InputJsonValue, sourceHash: hash({ data, source, templateHash }), expiresAt: new Date(Date.now() + 15 * 60 * 1000) }, select: { id: true } });
      return conversion;
    });
  }
  async review(rawId: unknown) {
    const { ownerId } = await this.authorize(); const id = z.uuid().parse(rawId);
    const conversion = await this.db.saleConversion.findFirst({ where: { id, adminId: ownerId }, include: { sales: { select: { id: true, number: true } } } });
    if (!conversion) throw new SaleError("Conferência não encontrada.");
    if (conversion.confirmedAt) return { conversion, snapshots: [], requestNumber: 0, confirmed: true };
    if (conversion.expiresAt <= new Date()) throw new SaleError("A conferência expirou. Revise os dados novamente.");
    const data = conversionSchema.parse(conversion.input); const templateHash = await this.renderer.fingerprint();
    return this.db.$transaction(async (tx) => {
      const source = await this.source(tx, data);
      if (conversion.sourceHash !== hash({ data, source, templateHash })) throw new SaleError("Os dados foram alterados após a conferência. Revise novamente antes de confirmar.");
      return { conversion, requestNumber: source.item.request.number, snapshots: data.units.map((_, index) => this.snapshot(data, source, index, templateHash)), confirmed: false };
    });
  }
  private async cleanup(keys: string[]) {
    if (!keys.length) return;
    try {
      // Em falha de conexão no COMMIT, nunca apagar arquivos que possam ter sido confirmados.
      const referenced = await this.db.saleDocument.findMany({ where: { storageKey: { in: keys } }, select: { storageKey: true } });
      for (const key of keys) if (!referenced.some((document) => document.storageKey === key)) await this.storage.remove(key);
    } catch { console.warn("Limpeza de documentos pendente. Conciliar arquivos privados com SaleDocument antes de remover órfãos."); }
  }
  async confirm(rawId: unknown) {
    const { ownerId } = await this.authorize(); const id = z.uuid().parse(rawId);
    for (let attempt = 0; ; attempt++) {
      const keys: string[] = [];
      try {
        return await this.db.$transaction(async (tx) => {
          const conversion = await tx.saleConversion.findFirst({ where: { id, adminId: ownerId }, include: { requestItem: { select: { requestId: true } }, sales: { select: { id: true, number: true } } } });
          if (!conversion) throw new SaleError("Conferência não encontrada.");
          if (conversion.confirmedAt) return conversion.sales;
          if (conversion.expiresAt <= new Date()) throw new SaleError("A conferência expirou. Revise os dados novamente.");
          const data = conversionSchema.parse(conversion.input);
          await tx.$queryRaw`SELECT "id" FROM "PurchaseRequest" WHERE "id" = ${conversion.requestItem.requestId} FOR UPDATE`;
          await tx.$queryRaw`SELECT "id" FROM "PurchaseRequestItem" WHERE "id" = ${data.requestItemId} FOR UPDATE`;
          for (const unitId of data.units.map((unit) => unit.equipmentUnitId).sort()) await tx.$queryRaw`SELECT "id" FROM "EquipmentUnit" WHERE "id" = ${unitId} FOR UPDATE`;
          const request = await tx.purchaseRequest.findUniqueOrThrow({ where: { id: conversion.requestItem.requestId }, select: { collaboratorId: true } });
          await tx.$queryRaw`SELECT "id" FROM "Collaborator" WHERE "id" = ${request.collaboratorId} FOR SHARE`;
          for (const personId of [data.representativeId, data.witnessId].sort()) await tx.$queryRaw`SELECT "id" FROM "AuthorizedPerson" WHERE "id" = ${personId} FOR SHARE`;
          const actor = await tx.admin.findUnique({ where: { id: ownerId }, select: { active: true } });
          if (!actor?.active) throw new SaleError("Seu acesso administrativo está inativo.");
          const templateHash = await this.renderer.fingerprint(); const source = await this.source(tx, data);
          if (conversion.sourceHash !== hash({ data, source, templateHash })) throw new SaleError("Os dados foram alterados após a conferência. Revise novamente antes de confirmar.");
          const sales = [];
          for (let index = 0; index < data.units.length; index++) {
            const snapshot = this.snapshot(data, source, index, templateHash);
            const sale = await tx.sale.create({ data: {
              collaboratorId: request.collaboratorId, equipmentUnitId: data.units[index].equipmentUnitId,
              requestItemId: data.requestItemId, requestUnitIndex: index + 1, conversionId: conversion.id,
              totalValue: snapshot.totalValue, installmentBalance: snapshot.installmentBalance, installmentCount: snapshot.installmentCount, installmentValue: snapshot.installmentValue,
              lastInstallmentValue: snapshot.lastInstallmentValue, firstInstallmentDate: snapshot.firstInstallmentDate, paymentMethod: snapshot.paymentMethod, saleDate: snapshot.saleDate, status: "COMPLETED",
              representativeId: data.representativeId, witnessId: data.witnessId,
            }, select: { id: true, number: true } });
            await tx.saleSnapshot.create({ data: { ...snapshot, saleId: sale.id } });
            const changed = await tx.equipmentUnit.updateMany({ where: { id: data.units[index].equipmentUnitId, status: "AVAILABLE", productId: source.item.productId }, data: { status: "SOLD" } });
            if (changed.count !== 1) throw new SaleError("Esta unidade não está mais disponível.");
            const pdf = await this.renderer.render(snapshot, sale.number);
            if (pdf.length < 100 || pdf.subarray(0, 5).toString() !== "%PDF-") throw new SaleError("Falha na geração do PDF. Nenhuma venda foi realizada.");
            const key = await this.storage.put(pdf); keys.push(key);
            await tx.saleDocument.create({ data: { saleId: sale.id, type: "PURCHASE_TERM", storageKey: key, fileName: `termo-compra-${saleCode(sale.number)}.pdf`, sizeBytes: pdf.length, sha256: createHash("sha256").update(pdf).digest("hex") } });
            sales.push(sale);
          }
          await tx.saleConversion.update({ where: { id: conversion.id }, data: { confirmedAt: new Date() } });
          const items = await tx.purchaseRequestItem.findMany({ where: { requestId: conversion.requestItem.requestId }, select: { quantity: true, _count: { select: { sales: { where: { status: "COMPLETED" } } } } } });
          if (items.every((item) => item._count.sales === item.quantity)) await tx.purchaseRequest.update({ where: { id: conversion.requestItem.requestId }, data: { completedAt: new Date() } });
          return sales;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120000, maxWait: 15000 });
      } catch (error) {
        await this.cleanup(keys);
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) continue;
        throw error;
      }
    }
  }
}
export function saleErrorMessage(error: unknown) {
  if (error instanceof SaleError) return error.message;
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Confira os dados da venda.";
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "Esta unidade ou item da solicitação já foi convertido por outra operação.";
  return "Não foi possível concluir a venda. Nenhuma alteração foi realizada. Confira a disponibilidade e tente novamente.";
}
