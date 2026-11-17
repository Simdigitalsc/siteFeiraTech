import { z } from "zod";
import { Prisma } from "@prisma/client";
import { installmentPlan } from "./installments";

import { newPaymentMethods } from "./sale-utils";
export { paymentLabels, newPaymentMethods, saleCode, formatCpf, formatDate } from "./sale-utils";
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida.").refine((value) => {
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= "1900-01-01" && value <= "2200-12-31";
}, "Informe uma data válida.");
const money = z.string().trim().transform((value) => value.replace(",", ".")).pipe(z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "Informe valores não negativos com até duas casas decimais."));
export const paymentBaseSchema = z.object({
  totalValue: money, installmentBalance: money,
  installmentCount: z.number().int().min(0).max(999), installmentValue: money,
  firstInstallmentDate: z.union([dateSchema, z.literal("")]),
  paymentMethod: z.enum(newPaymentMethods),
}).strict();
export function validatePayment(data: Omit<z.infer<typeof paymentBaseSchema>, "paymentMethod">, ctx: z.RefinementCtx) {
  const total = new Prisma.Decimal(data.totalValue);
  const balance = new Prisma.Decimal(data.installmentBalance);
  const installment = new Prisma.Decimal(data.installmentValue);
  if (balance.gt(total)) ctx.addIssue({ code: "custom", message: "O saldo a parcelar não pode superar o valor total." });
  if (balance.isZero()) {
    if (data.installmentCount !== 0 || !installment.isZero() || data.firstInstallmentDate !== "") ctx.addIssue({ code: "custom", message: "Sem saldo a parcelar, informe zero parcelas, valor zero e deixe a primeira parcela vazia." });
  } else if (!data.installmentCount || installment.lte(0) || !data.firstInstallmentDate || !installmentPlan(data.installmentBalance, data.installmentCount, data.installmentValue)) {
    ctx.addIssue({ code: "custom", message: "Confira o parcelamento: quantidade e valor devem ser positivos e a data é obrigatória. A última parcela absorve apenas a diferença de arredondamento em centavos." });
  }
}
export const paymentSchema = paymentBaseSchema.superRefine(validatePayment);
export const conversionSchema = z.object({
  requestItemId: z.string().min(1).max(100), saleDate: dateSchema,
  representativeId: z.string().min(1, "Selecione o representante.").max(100), witnessId: z.string().min(1, "Selecione a testemunha.").max(100),
  units: z.array(z.object({ equipmentUnitId: z.string().min(1).max(100), payment: paymentSchema }).strict()).min(1).max(999),
}).strict().superRefine((data, ctx) => {
  if (data.witnessId === data.representativeId) ctx.addIssue({ code: "custom", message: "Representante e testemunha devem ser pessoas diferentes." });
  if (new Set(data.units.map((unit) => unit.equipmentUnitId)).size !== data.units.length) ctx.addIssue({ code: "custom", message: "Selecione unidades físicas distintas para cada equipamento." });
});
export type ConversionInput = z.infer<typeof conversionSchema>;
