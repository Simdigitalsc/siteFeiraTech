import { z } from "zod";
import { emailSchema, passwordSchema } from "./validation";

const name = z.string().trim().min(5, "Informe o nome completo, com pelo menos 5 caracteres.").max(150);
const confirmation = { password: passwordSchema, confirmPassword: z.string().max(128) };
const same = (data: { password: string; confirmPassword: string }) => data.password === data.confirmPassword;
const mismatch = { message: "A confirmação da senha não confere.", path: ["confirmPassword"] };
export const accountCreateSchema = z.object({ name, email: emailSchema, active: z.boolean(), ...confirmation }).strict().refine(same, mismatch);
export const accountEditSchema = z.object({ name, email: emailSchema, active: z.boolean(), version: z.iso.datetime() }).strict();
export const accountStatusSchema = z.object({ active: z.boolean(), version: z.iso.datetime() }).strict();
export const accountResetSchema = z.object({ ...confirmation, version: z.iso.datetime() }).strict().refine(same, mismatch);
export const ownPasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), ...confirmation }).strict().refine(same, mismatch);
export const ownProfileSchema = z.object({ name, version: z.iso.datetime() }).strict();
export const accountIdSchema = z.string().min(1).max(100);
export const accountListSchema = z.object({ q: z.string().trim().max(100), status: z.enum(["", "active", "inactive"]), page: z.number().int().min(1).max(99999) }).strict();
