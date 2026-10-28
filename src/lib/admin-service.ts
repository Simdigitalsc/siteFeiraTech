import { Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { activeSchema, authorizedPersonSchema, collaboratorSchema, imageManifestSchema, newCollaboratorSchema, passwordResetSchema, productSchema, recordIdSchema, unitSchema, versionSchema } from "./admin-validation";
import { hashPassword } from "./password";
import { type ImageStorage, prepareProductImage } from "./image-storage";

export class AdminError extends Error {}
const conflict = () => new AdminError("Este registro foi alterado por outra pessoa. Recarregue a página antes de salvar.");
const safeCollaborator = { id: true, fullName: true, cpf: true, email: true, department: true, phone: true, active: true, updatedAt: true } satisfies Prisma.CollaboratorSelect;

// A autorização é obrigatória em cada método público; injetada no servidor e nos testes.
export class AdminService {
  constructor(private readonly db: PrismaClient, private readonly storage: ImageStorage, private readonly authorize: () => Promise<unknown>) {}

  private async cleanup(keys: string[]) {
    for (const key of keys) {
      try { await this.storage.remove(key); }
      catch { console.warn("Não foi possível remover uma imagem órfã do armazenamento. Verifique a manutenção do storage."); }
    }
  }

  async saveProduct(input: unknown, manifest: unknown, files: File[], record?: { id: string; version: string }) {
    await this.authorize();
    const data = productSchema.parse(input);
    const images = imageManifestSchema.parse(manifest);
    if (files.length > 8 || images.filter((image) => image.uploadIndex !== undefined).length !== files.length) throw new AdminError("Seleção de imagens inconsistente.");
    const id = record ? recordIdSchema.parse(record.id) : undefined;
    const version = record ? versionSchema.parse(record.version) : undefined;
    const existing = id ? await this.db.product.findUnique({ where: { id }, include: { images: true } }) : null;
    if (id && !existing) throw new AdminError("Produto não encontrado.");
    if (existing && existing.updatedAt.toISOString() !== version) throw conflict();
    const stored: string[] = [];
    try {
      const imageData: Omit<Prisma.ProductImageCreateManyInput, "productId">[] = [];
      for (const [position, image] of images.entries()) {
        if (image.id) {
          const old = existing?.images.find((item) => item.id === image.id);
          if (!old) throw new AdminError("Imagem não pertence a este produto. Recarregue a página.");
          imageData.push({ id: old.id, url: old.url, storageKey: old.storageKey, alt: image.alt, position, createdAt: old.createdAt });
        } else {
          const file = files[image.uploadIndex!];
          if (!file) throw new AdminError("Arquivo de imagem não encontrado.");
          const saved = await this.storage.put(await prepareProductImage(file));
          stored.push(saved.key);
          imageData.push({ id: randomUUID(), url: saved.url, storageKey: saved.key, alt: image.alt, position });
        }
      }
      const product = await this.db.$transaction(async (tx) => {
        if (id) {
          const updated = await tx.product.updateMany({ where: { id, updatedAt: new Date(version!) }, data });
          if (!updated.count) throw conflict();
          await tx.productImage.deleteMany({ where: { productId: id } });
          if (imageData.length) await tx.productImage.createMany({ data: imageData.map((image) => ({ ...image, productId: id })) });
          return { id };
        }
        return tx.product.create({ data: { ...data, images: { create: imageData } }, select: { id: true } });
      });
      const retained = new Set(imageData.map((image) => image.storageKey));
      await this.cleanup((existing?.images ?? []).flatMap((image) => image.storageKey && !retained.has(image.storageKey) ? [image.storageKey] : []));
      return product;
    } catch (error) { await this.cleanup(stored); throw error; }
  }

  async setActive(kind: "product" | "collaborator" | "person", rawId: unknown, input: unknown) {
    await this.authorize();
    const id = recordIdSchema.parse(rawId);
    const { active } = activeSchema.parse(input);
    return this.db.$transaction(async (tx) => {
      if (kind === "product") await tx.product.update({ where: { id }, data: { active }, select: { id: true } });
      else if (kind === "person") await tx.authorizedPerson.update({ where: { id }, data: { active }, select: { id: true } });
      else {
        await tx.collaborator.update({ where: { id }, data: { active }, select: { id: true } });
        if (!active) await tx.session.deleteMany({ where: { collaboratorId: id } });
      }
    });
  }

  async deleteProduct(rawId: unknown) {
    await this.authorize();
    const id = recordIdSchema.parse(rawId);
    const images = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${id} FOR UPDATE`;
      const product = await tx.product.findUnique({ where: { id }, include: { images: true, _count: { select: { units: true, requestItems: true, cartItems: true } } } });
      if (!product) throw new AdminError("Produto não encontrado.");
      if (product._count.units || product._count.requestItems || product._count.cartItems) throw new AdminError("Não é possível excluir: o produto possui unidades físicas, solicitações ou carrinhos vinculados. Desative o produto.");
      await tx.product.delete({ where: { id } });
      return product.images;
    });
    await this.cleanup(images.flatMap((image) => image.storageKey ? [image.storageKey] : []));
  }

  async saveUnit(input: unknown, record?: { id: string; version: string }) {
    await this.authorize();
    const data = unitSchema.parse(input);
    const id = record ? recordIdSchema.parse(record.id) : undefined;
    const version = record ? versionSchema.parse(record.version) : undefined;
    return this.db.$transaction(async (tx) => {
      if (!id) return tx.equipmentUnit.create({ data, select: { id: true } });
      await tx.$queryRaw`SELECT "id" FROM "EquipmentUnit" WHERE "id" = ${id} FOR UPDATE`;
      const unit = await tx.equipmentUnit.findUnique({ where: { id } });
      if (!unit || unit.productId !== data.productId) throw new AdminError("Unidade não encontrada neste produto.");
      if (unit.status === "SOLD" || unit.status === "RESERVED") throw new AdminError("Unidades vendidas ou reservadas não podem ser alteradas pelo formulário comum.");
      const result = await tx.equipmentUnit.updateMany({ where: { id, updatedAt: new Date(version!) }, data });
      if (!result.count) throw conflict();
      return { id };
    });
  }

  async deleteUnit(rawId: unknown) {
    await this.authorize();
    const id = recordIdSchema.parse(rawId);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "EquipmentUnit" WHERE "id" = ${id} FOR UPDATE`;
      const unit = await tx.equipmentUnit.findUnique({ where: { id }, include: { _count: { select: { sales: true } } } });
      if (!unit) throw new AdminError("Unidade não encontrada.");
      if (unit.status === "SOLD" || unit.status === "RESERVED" || unit._count.sales) throw new AdminError("Não é possível excluir uma unidade vendida, reservada ou com histórico de venda. Use desativação quando disponível.");
      await tx.equipmentUnit.delete({ where: { id } });
    });
  }

  async saveCollaborator(input: unknown, record?: { id: string; version: string }) {
    await this.authorize();
    if (!record) {
      const { password, ...data } = newCollaboratorSchema.parse(input);
      return this.db.collaborator.create({ data: { ...data, passwordHash: await hashPassword(password) }, select: safeCollaborator });
    }
    const id = recordIdSchema.parse(record.id);
    const version = versionSchema.parse(record.version);
    const data = collaboratorSchema.parse(input);
    return this.db.$transaction(async (tx) => {
      const result = await tx.collaborator.updateMany({ where: { id, updatedAt: new Date(version) }, data });
      if (!result.count) throw conflict();
      if (!data.active) await tx.session.deleteMany({ where: { collaboratorId: id } });
      return tx.collaborator.findUniqueOrThrow({ where: { id }, select: safeCollaborator });
    });
  }

  async resetPassword(rawId: unknown, input: unknown) {
    await this.authorize();
    const id = recordIdSchema.parse(rawId);
    const { password } = passwordResetSchema.parse(input);
    const passwordHash = await hashPassword(password);
    await this.db.$transaction(async (tx) => {
      await tx.collaborator.update({ where: { id }, data: { passwordHash }, select: { id: true } });
      await tx.session.deleteMany({ where: { collaboratorId: id } });
    });
  }

  async savePerson(input: unknown, record?: { id: string; version: string }) {
    await this.authorize();
    const data = authorizedPersonSchema.parse(input);
    if (!record) return this.db.authorizedPerson.create({ data });
    const id = recordIdSchema.parse(record.id);
    const version = versionSchema.parse(record.version);
    const result = await this.db.authorizedPerson.updateMany({ where: { id, updatedAt: new Date(version) }, data });
    if (!result.count) throw conflict();
    return { id };
  }

  async deletePersonOrCollaborator(kind: "person" | "collaborator", rawId: unknown) {
    await this.authorize();
    const id = recordIdSchema.parse(rawId);
    await this.db.$transaction(async (tx) => {
      if (kind === "collaborator") {
        await tx.$queryRaw`SELECT "id" FROM "Collaborator" WHERE "id" = ${id} FOR UPDATE`;
        const person = await tx.collaborator.findUnique({ where: { id }, include: { _count: { select: { sales: true, requests: true } } } });
        if (!person) throw new AdminError("Colaborador não encontrado.");
        if (person._count.sales || person._count.requests) throw new AdminError("Este colaborador possui vendas ou solicitações no histórico e não pode ser excluído. Desative o acesso.");
        await tx.collaborator.delete({ where: { id } });
      } else {
        await tx.$queryRaw`SELECT "id" FROM "AuthorizedPerson" WHERE "id" = ${id} FOR UPDATE`;
        const person = await tx.authorizedPerson.findUnique({ where: { id }, include: { _count: { select: { representedSales: true, witnessedSales: true, legacySecondWitnessSales: true } } } });
        if (!person) throw new AdminError("Pessoa autorizada não encontrada.");
        if (Object.values(person._count).some((count) => count > 0)) throw new AdminError("Esta pessoa está vinculada a uma venda ou termo e não pode ser excluída. Desative o cadastro.");
        await tx.authorizedPerson.delete({ where: { id } });
      }
    });
  }
}

export function adminErrorMessage(error: unknown) {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Dados inválidos.";
  if (error instanceof AdminError) return error.message;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "Já existe um cadastro com este CPF, e-mail, patrimônio ou número de série. Confira os dados.";
    if (error.code === "P2003") return "Existem registros vinculados ou o cadastro selecionado não está mais disponível. Prefira desativar e recarregue a página.";
    if (error.code === "P2025") return "Registro não encontrado. Recarregue a página.";
  }
  // Erros de upload são produzidos por prepareProductImage, sem expor detalhes internos.
  if (error instanceof Error && /^(Envie apenas|Cada imagem|Tamanho de imagem|Imagem inválida)/.test(error.message)) return error.message;
  return "Não foi possível concluir a operação. Verifique a conexão com o banco e tente novamente.";
}
