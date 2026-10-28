import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { settingsSchema } from "./settings-validation";

export class SettingsError extends Error {}
const conflict = () => new SettingsError("As configurações foram alteradas por outro administrador. Recarregue a página antes de salvar.");
export class SettingsService {
  constructor(private readonly db: PrismaClient, private readonly authorize: () => Promise<{ ownerId: string; id: string }>) {}
  async save(input: unknown) {
    const actor = await this.authorize();
    const { version, ...data } = settingsSchema.parse(input);
    return this.db.$transaction(async tx => {
      // Impede revogação/desativação no meio desta gravação e revalida a sessão.
      await tx.$queryRaw`SELECT "id" FROM "Admin" WHERE "id" = ${actor.ownerId} FOR SHARE`;
      const session = await tx.session.findFirst({ where: { id: actor.id, adminId: actor.ownerId, role: "ADMIN", expiresAt: { gt: new Date() }, admin: { active: true } }, select: { id: true } });
      if (!session) throw new SettingsError("Sua sessão não está mais ativa. Entre novamente.");
      // Serializa também o primeiro cadastro, quando ainda não existe a linha fair.
      await tx.$executeRawUnsafe('LOCK TABLE "Settings" IN SHARE ROW EXCLUSIVE MODE');
      const current = await tx.settings.findUnique({ where: { id: "fair" }, select: { updatedAt: true } });
      if ((current?.updatedAt.toISOString() ?? "") !== version) throw conflict();
      return tx.settings.upsert({ where: { id: "fair" }, create: { id: "fair", ...data }, update: data });
    });
  }
}
export function settingsErrorMessage(error: unknown) {
  if (error instanceof SettingsError) return error.message;
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Confira as configurações informadas.";
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return conflict().message;
  return "Não foi possível salvar as configurações. Verifique a conexão e tente novamente.";
}
