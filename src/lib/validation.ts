import { z } from "zod";

const optionalIdentifier = z.string().trim().max(150).nullish().transform((value) => value || null);
export const equipmentIdentifiersSchema = z.object({
  serialNumber: optionalIdentifier,
  assetNumber: optionalIdentifier,
}).refine((unit) => unit.serialNumber !== null || unit.assetNumber !== null, {
  message: "Informe o número de série ou o patrimônio da unidade.",
  path: ["assetNumber"],
});

export function isValidCpf(value: string): boolean {
  if (!/^\d{11}$/.test(value) || /^(\d)\1{10}$/.test(value)) return false;
  return [9, 10].every((length) => {
    const sum = [...value.slice(0, length)].reduce((total, digit, i) => total + Number(digit) * (length + 1 - i), 0);
    const check = (sum * 10) % 11;
    return (check === 10 ? 0 : check) === Number(value[length]);
  });
}

export const emailSchema = z.string().trim().toLowerCase().email("Informe um e-mail válido.").max(254);
export const cpfSchema = z.string().trim().max(18)
  .regex(/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/, "Informe um CPF válido, com 11 dígitos ou no formato 000.000.000-00.")
  .transform((value) => value.replace(/\D/g, "")).refine(isValidCpf, "Informe um CPF válido.");
export const passwordSchema = z.string().min(12, "Use pelo menos 12 caracteres na senha.").max(128);
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe a senha.").max(128),
});
export const registrationSchema = z.object({
  fullName: z.string().trim().min(5, "Informe o nome completo.").max(150),
  cpf: cpfSchema,
  email: emailSchema,
  department: z.string().trim().min(2, "Informe o setor.").max(100),
  phone: z.string().max(22).transform((v) => v.replace(/\D/g, "")).refine((v) => /^\d{10,15}$/.test(v), "Informe um telefone válido."),
  password: passwordSchema,
  confirmPassword: z.string().max(128),
}).refine((value) => value.password === value.confirmPassword, { message: "A confirmação da senha não confere.", path: ["confirmPassword"] });

export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string") return "/carrinho";
  // Lista fechada impede redirects externos e acesso à área administrativa.
  if (["/carrinho", "/carrinho/conferir", "/minha-conta", "/#equipamentos"].includes(value)) return value;
  if (/^\/(?:equipamentos|produtos)\/[a-zA-Z0-9_-]+$/.test(value)) return value;
  if (/^\/minha-conta\/solicitacoes\/[a-zA-Z0-9_-]+$/.test(value)) return value;
  return "/carrinho";
}
