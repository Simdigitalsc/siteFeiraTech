import { z } from "zod";
import { paymentBaseSchema, validatePayment } from "./sale-validation";
import { newPaymentMethods } from "./sale-utils";

// Permite manter métodos históricos, sem disponibilizá-los para uma nova venda.
export const revisionPaymentSchema = paymentBaseSchema.extend({ paymentMethod: z.enum([...newPaymentMethods, "CASH", "BANK_TRANSFER"]) }).superRefine(validatePayment);
export const termRevisionSchema = z.object({
  saleId: z.string().min(1).max(100), operationId: z.uuid(), baseRevisionId: z.string().max(100),
  representativeId: z.string().min(1, "Selecione o representante.").max(100),
  witnessId: z.string().min(1, "Selecione a testemunha.").max(100),
  reason: z.string().trim().min(5, "Informe o motivo da revisão com pelo menos 5 caracteres.").max(1000),
  payment: revisionPaymentSchema.nullable(),
}).strict().refine(data => data.representativeId !== data.witnessId, "Representante e testemunha devem ser pessoas diferentes.");
export type RevisionPayment = z.infer<typeof revisionPaymentSchema>;
export type TermRevisionInput = z.infer<typeof termRevisionSchema>;
