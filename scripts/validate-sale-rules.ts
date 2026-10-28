import "dotenv/config";
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { PrismaClient, Prisma } from "@prisma/client";
import { installmentPlan } from "../src/lib/installments";
import { termFixture } from "../tests/fixtures/term-data";

// Verifica constraints no PostgreSQL configurado; todos os fixtures são revertidos.
async function main() {
  const db = new PrismaClient();
  const counts = async () => ({ sales: await db.sale.count(), snapshots: await db.saleSnapshot.count(), documents: await db.saleDocument.count(), conversions: await db.saleConversion.count() });
  try {
    const version = await db.$queryRaw<{ version: string }[]>`SELECT version()`;
    assert.match(version[0].version, /^PostgreSQL/);
    const before = await counts();
    for (const [balance, count] of [["0", 0], ["600", 3], ["100", 3]] as const) {
      const rollback = new Error("rollback intencional dos fixtures");
      try {
        await db.$transaction(async (tx) => {
          const suffix = randomUUID(); const cpf = () => String(randomInt(10000000000, 99999999999));
          const admin = await tx.admin.create({ data: { name: "Teste temporário", email: `test-${suffix}@example.test`, passwordHash: "fixture-only" } });
          const collaborator = await tx.collaborator.create({ data: { fullName: "Teste temporário", email: `test-${suffix}@example.test`, cpf: cpf(), department: "Teste", phone: "00000000000", passwordHash: "fixture-only" } });
          const representative = await tx.authorizedPerson.create({ data: { name: "Representante temporário", cpf: cpf(), role: "Teste" } });
          const witness = await tx.authorizedPerson.create({ data: { name: "Testemunha temporária", cpf: cpf(), role: "Teste" } });
          const product = await tx.product.create({ data: { name: "Produto temporário", category: "MONITOR", brand: "Teste", model: "Teste", price: 600, description: "Fixture revertido" } });
          const unit = await tx.equipmentUnit.create({ data: { productId: product.id, assetNumber: suffix, accessories: "Teste", condition: "Teste", operatingCondition: "Teste", knownDefects: "Teste" } });
          const request = await tx.purchaseRequest.create({ data: { collaboratorId: collaborator.id, status: "APPROVED", items: { create: { productId: product.id, quantity: 1, unitPriceSnapshot: 600 } } }, include: { items: true } });
          const conversion = await tx.saleConversion.create({ data: { requestItemId: request.items[0].id, adminId: admin.id, input: {}, sourceHash: "a".repeat(64), expiresAt: new Date(Date.now() + 60000) } });
          const plan = count ? installmentPlan(balance, count)! : null;
          const snapshot = { ...termFixture("a".repeat(64)), totalValue: new Prisma.Decimal(600), installmentBalance: new Prisma.Decimal(balance), installmentCount: count, installmentValue: new Prisma.Decimal(plan?.value ?? 0), lastInstallmentValue: plan ? new Prisma.Decimal(plan.lastValue) : null, firstInstallmentDate: count ? new Date("2026-11-05") : null, paymentMethod: count ? "PAYROLL_DEDUCTION" as const : "PIX" as const, representativeName: representative.name, representativeRole: representative.role, representativeCpf: representative.cpf, witnessName: witness.name, witnessCpf: witness.cpf, collaboratorName: collaborator.fullName, collaboratorCpf: collaborator.cpf, equipmentName: product.name, equipmentBrand: product.brand, equipmentModel: product.model, equipmentAssetNumber: unit.assetNumber, equipmentSerial: unit.serialNumber };
          const sale = await tx.sale.create({ data: { collaboratorId: collaborator.id, equipmentUnitId: unit.id, requestItemId: request.items[0].id, requestUnitIndex: 1, conversionId: conversion.id, representativeId: representative.id, witnessId: witness.id, totalValue: snapshot.totalValue, installmentBalance: snapshot.installmentBalance, installmentCount: count, installmentValue: snapshot.installmentValue, lastInstallmentValue: snapshot.lastInstallmentValue, firstInstallmentDate: snapshot.firstInstallmentDate, paymentMethod: count ? "PAYROLL_DEDUCTION" : "PIX", status: "COMPLETED" } });
          await tx.saleSnapshot.create({ data: { ...snapshot, saleId: sale.id } });
          await tx.equipmentUnit.update({ where: { id: unit.id }, data: { status: "SOLD" } });
          // Metadado transitório para exercitar a integridade; nunca é confirmado ou publicado.
          await tx.saleDocument.create({ data: { saleId: sale.id, type: "PURCHASE_TERM", storageKey: `${suffix}.pdf`, fileName: "fixture.pdf", sha256: "f".repeat(64), sizeBytes: 100 } });
          await tx.saleConversion.update({ where: { id: conversion.id }, data: { confirmedAt: new Date() } });
          await tx.purchaseRequest.update({ where: { id: request.id }, data: { completedAt: new Date() } });
          await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
          assert.equal(sale.legacyWitness2Id, null);
          if (balance === "100") assert.equal(sale.lastInstallmentValue?.toFixed(2), "33.34");
          // Confirma que a proteção append-only permanece ativa no servidor nativo.
          await tx.$executeRawUnsafe("SAVEPOINT immutable_check");
          await assert.rejects(tx.saleSnapshot.update({ where: { saleId: sale.id }, data: { witnessName: "Não permitido" } }), /immutable/);
          await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT immutable_check");
          throw rollback;
        });
      } catch (error) { if (error !== rollback) throw error; }
      console.info(`PostgreSQL real: saldo ${balance}, ${count} parcelas, uma testemunha e integridade transacional aprovados; fixtures revertidos.`);
    }
    assert.deepEqual(await counts(), before);
    console.info("Contagens de vendas, snapshots, documentos e conversões preservadas.");
  } finally { await db.$disconnect(); }
}
void main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Falha na validação nativa"); process.exitCode = 1; });
