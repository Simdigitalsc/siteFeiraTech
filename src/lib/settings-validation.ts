import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const whatsapp = text(25).refine(value => !value || (/^[+\d\s().-]+$/.test(value) && /^[1-9]\d{9,14}$/.test(value.replace(/\D/g, ""))), "Informe código do país, DDD e número do WhatsApp.")
  .transform(value => value.replace(/\D/g, "") || null);
export const settingsSchema = z.object({
  companyName: text(150).min(2, "Informe o nome da empresa."),
  companyDocument: text(50).transform(value => value || null),
  companyCity: text(100).min(2, "Informe a cidade."),
  companyState: text(2).toUpperCase().regex(/^[A-Z]{2}$/, "Informe o estado com duas letras, como SC."),
  welcomeMessage: text(5000),
  paymentInstructions: text(10000),
  pickupInstructions: text(10000),
  itWhatsapp: whatsapp,
  active: z.boolean(),
  version: z.union([z.iso.datetime(), z.literal("")]),
}).strict();
