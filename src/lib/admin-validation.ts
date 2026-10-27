import { z } from "zod";
import { cpfSchema, emailSchema, equipmentIdentifiersSchema, passwordSchema } from "./validation";

export const categories = { MONITOR: "Monitor", DESKTOP: "Desktop", CELLPHONE: "Celular" } as const;
export const unitStatuses = { AVAILABLE: "Disponível", INACTIVE: "Inativo", SOLD: "Vendido", RESERVED: "Reservado" } as const;
export const imageLimits = { count: 8, bytes: 5 * 1024 * 1024 } as const;
const id = z.string().min(1).max(100);
const text = (max: number) => z.string().trim().max(max);
const cpf = cpfSchema;
const money = z.string().trim().transform((v) => v.replace(",", ".")).pipe(z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "Informe um preço válido, com até duas casas decimais."));
export const productSchema = z.object({
  name: text(150).min(2, "Informe o nome do produto."),
  category: z.enum(["MONITOR", "DESKTOP", "CELLPHONE"]),
  brand: text(100).min(1, "Informe a marca."), model: text(100).min(1, "Informe o modelo."),
  price: money, description: text(10000),
  specifications: z.string().max(10000).transform((value, ctx) => {
    try {
      const parsed: unknown = value.trim() ? JSON.parse(value) : {};
      const result = z.record(z.string().min(1).max(100), z.string().max(500)).safeParse(parsed);
      if (result.success && Object.keys(result.data).length <= 30) return result.data;
    } catch { /* Retorna erro amigável abaixo. */ }
    ctx.addIssue({ code: "custom", message: 'Use especificações como objeto JSON de textos, por exemplo {"Memória":"8 GB"} (até 30 campos).' });
    return z.NEVER;
  }),
  active: z.boolean(),
  published: z.boolean().default(false),
}).strict();

export const imageManifestSchema = z.array(z.object({
  id: id.optional(), uploadIndex: z.number().int().min(0).max(7).optional(),
  alt: text(200).min(1, "Descreva a imagem."),
}).strict().refine((image) => (image.id !== undefined) !== (image.uploadIndex !== undefined), "Imagem inválida."))
  .max(imageLimits.count, "Use no máximo 8 imagens.")
  .refine((images) => new Set(images.map((image) => image.id ?? `upload:${image.uploadIndex}`)).size === images.length, "Há imagens repetidas.");

export const unitSchema = equipmentIdentifiersSchema.safeExtend({
  productId: id,
  accessories: text(3000), condition: text(3000).min(1, "Informe o estado de conservação."),
  operatingCondition: text(3000).min(1, "Informe as condições de funcionamento."), knownDefects: text(3000),
  status: z.enum(["AVAILABLE", "INACTIVE"], { error: "Somente Disponível e Inativo são permitidos neste formulário." }),
}).strict();

export const collaboratorSchema = z.object({
  fullName: text(150).min(5, "Informe o nome completo."), cpf, email: emailSchema,
  department: text(100),
  phone: z.string().max(22).transform((v) => v.replace(/\D/g, "")).refine((v) => !v || /^\d{10,15}$/.test(v), "Informe um telefone válido ou deixe vazio."),
  active: z.boolean(),
}).strict();
export const newCollaboratorSchema = collaboratorSchema.extend({ password: passwordSchema });
export const authorizedPersonSchema = z.object({
  name: text(150).min(5, "Informe o nome completo."), cpf,
  role: text(150).min(2, "Informe o cargo ou função."), active: z.boolean(),
}).strict();
export const recordIdSchema = id;
export const versionSchema = z.iso.datetime();
export const passwordResetSchema = z.object({ password: passwordSchema }).strict();
export const activeSchema = z.object({ active: z.boolean() }).strict();

export function listParams(params: Record<string, string | string[] | undefined>) {
  const string = (key: string) => typeof params[key] === "string" ? (params[key] as string).slice(0, 100).trim() : "";
  const page = Number(string("page"));
  return { q: string("q"), status: string("status"), category: string("category"),
    page: Number.isSafeInteger(page) && page > 0 && page < 100000 ? page : 1, pageSize: 15 };
}
