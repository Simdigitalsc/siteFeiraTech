import { Prisma } from "@prisma/client";
import type { TermSnapshot } from "../../src/lib/term-pdf";
export function termFixture(termTemplateHash: string): TermSnapshot {
  return {
    version: 2, collaboratorName: "COLABORADOR FICTÍCIO PARA TESTES", collaboratorCpf: "00000000191",
    equipmentName: "Equipamento de teste sem validade comercial", equipmentBrand: "Marca Exemplo", equipmentModel: "Modelo Exemplo",
    equipmentSerial: "TESTE-SERIAL", equipmentAssetNumber: "TESTE-1001", equipmentAccessories: "Carregador e cabo USB",
    equipmentCondition: "Bom, com sinais de uso", equipmentOperatingCondition: "Funções verificadas para o teste", equipmentDefects: "Riscos leves na carcaça",
    representativeName: "REPRESENTANTE FICTÍCIO", representativeCpf: "00000000272", representativeRole: "Função de teste",
    witnessName: "TESTEMUNHA FICTÍCIA", witnessCpf: "00000000353", legacyWitness2Name: null, legacyWitness2Cpf: null,
    totalValue: new Prisma.Decimal("120.50"), installmentBalance: new Prisma.Decimal("120.50"), installmentCount: 2, installmentValue: new Prisma.Decimal("60.25"), lastInstallmentValue: new Prisma.Decimal("60.25"),
    firstInstallmentDate: new Date("2026-11-05T00:00:00Z"), paymentMethod: "PAYROLL_DEDUCTION", saleDate: new Date("2026-10-27T12:00:00Z"),
    companyName: "Sim Digital", companyDocument: null, companyCity: "Florianópolis", companyState: "SC", termTemplateHash,
  };
}
