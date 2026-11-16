import { z } from "zod";
import { dateSchema } from "./sale-validation";
import { newPaymentMethods } from "./sale-utils";
import { orderPayment } from "./order-payment";

export const orderSaleSchema = z.object({
  requestId: z.string().min(1).max(100), saleDate: dateSchema,
  representativeId: z.string().min(1, "Selecione o representante.").max(100),
  witnessId: z.string().min(1, "Selecione a testemunha.").max(100),
  installmentCount: z.number().int().min(0).max(999),
  firstInstallmentDate: z.union([dateSchema, z.literal("")]), paymentMethod: z.enum(newPaymentMethods),
  units: z.array(z.object({
    requestItemId: z.string().min(1).max(100), equipmentUnitId: z.string().min(1).max(100),
    totalValue: z.string().trim().transform(value => value.replace(",", ".")).pipe(z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "Informe um valor válido com até duas casas decimais.")),
  }).strict()).min(1).max(999),
}).strict().superRefine((data, ctx) => {
  if (data.representativeId === data.witnessId) ctx.addIssue({ code: "custom", message: "Representante e testemunha devem ser pessoas diferentes." });
  if (new Set(data.units.map(unit => unit.equipmentUnitId)).size !== data.units.length) ctx.addIssue({ code: "custom", message: "Selecione unidades físicas distintas." });
  if (data.installmentCount > 0 && !data.firstInstallmentDate) ctx.addIssue({ code: "custom", message: "Informe a data da primeira parcela." });
  if (!data.installmentCount && data.firstInstallmentDate) ctx.addIssue({ code: "custom", message: "Pagamento integral não deve conter data de primeira parcela." });
  try { orderPayment(data.units.map(unit => unit.totalValue), data.installmentCount); }
  catch (error) { ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : "Confira o pagamento." }); }
});
export type OrderSaleInput = z.infer<typeof orderSaleSchema>;
