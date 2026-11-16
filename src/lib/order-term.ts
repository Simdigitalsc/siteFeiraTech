import { Prisma } from "@prisma/client";
import type { TermSnapshot } from "./term-pdf";
import type { orderPayment } from "./order-payment";

export type OrderTerm = { header: TermSnapshot; items: TermSnapshot[]; requestNumber: number; termNumber: number; payment: ReturnType<typeof orderPayment> };
export function freezeOrderTerm(term: OrderTerm): Prisma.InputJsonValue { return JSON.parse(JSON.stringify(term)); }
export function readOrderTerm(value: Prisma.JsonValue): OrderTerm {
  const data = value as unknown as OrderTerm;
  const snapshot = (raw: TermSnapshot): TermSnapshot => ({ ...raw,
    totalValue: new Prisma.Decimal(raw.totalValue), installmentBalance: new Prisma.Decimal(raw.installmentBalance),
    installmentValue: new Prisma.Decimal(raw.installmentValue), lastInstallmentValue: raw.lastInstallmentValue === null ? null : new Prisma.Decimal(raw.lastInstallmentValue),
    saleDate: new Date(raw.saleDate), firstInstallmentDate: raw.firstInstallmentDate ? new Date(raw.firstInstallmentDate) : null,
  });
  return { ...data, header: snapshot(data.header), items: data.items.map(snapshot) };
}
