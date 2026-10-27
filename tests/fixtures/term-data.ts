import { Prisma } from "@prisma/client";
import type { TermSnapshot } from "../../src/lib/term-pdf";
export function termFixture(termTemplateHash: string): TermSnapshot {
  return {
    version: 1, collaboratorName: "COLABORADOR FICTÍCIO PARA TESTES", collaboratorCpf: "00000000191",
    equipmentName: "Equipamento de teste sem validade comercial", equipmentBrand: "Marca Exemplo", equipmentModel: "Modelo Exemplo",
    equipmentSerial: "TESTE-SERIAL", equipmentAssetNumber: "TESTE-1001", equipmentAccessories: "Carregador e cabo USB",
    equipmentCondition: "Bom, com sinais de uso", equipmentOperatingCondition: "Funções verificadas para o teste", equipmentDefects: "Riscos leves na carcaça",
    representativeName: "REPRESENTANTE FICTÍCIO", representativeCpf: "00000000272", representativeRole: "Função de teste",
    witness1Name: "TESTEMUNHA FICTÍCIA UM", witness1Cpf: "00000000353", witness2Name: "TESTEMUNHA FICTÍCIA DOIS", witness2Cpf: "00000000434",
    totalValue: new Prisma.Decimal("120.50"), installmentBalance: new Prisma.Decimal("120.50"), installmentCount: 2, installmentValue: new Prisma.Decimal("60.25"),
    firstInstallmentDate: new Date("2026-11-05T00:00:00Z"), paymentMethod: "PAYROLL_DEDUCTION", saleDate: new Date("2026-10-27T12:00:00Z"),
    companyName: "Sim Digital", companyDocument: null, companyCity: "Florianópolis", companyState: "SC", termTemplateHash,
  };
}
