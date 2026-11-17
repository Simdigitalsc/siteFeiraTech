import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { isPublicProduct, whatsappLink } from "./request-utils";
import { withOrderDocuments } from "./sale-queries";

export class PurchaseError extends Error {}
const idSchema = z.string().min(1).max(100);
const quantitySchema = z.number().int().min(1, "Solicite pelo menos uma unidade.").max(999, "Limite de 999 unidades por item.");
const cartLineSchema = z.object({ productId: idSchema, quantity: quantitySchema }).strict();
const cartProduct = { id: true, name: true, brand: true, model: true, price: true, active: true, published: true,
  images: { select: { url: true, alt: true }, orderBy: { position: "asc" as const }, take: 1 },
  _count: { select: { units: { where: { status: "AVAILABLE" as const } } } },
} satisfies Prisma.ProductSelect;
const cartInclude = { items: { orderBy: { productId: "asc" as const }, include: { product: { select: cartProduct } } } } satisfies Prisma.CartInclude;
type Basket = Prisma.CartGetPayload<{ include: typeof cartInclude }>;
const profileSelect = { id: true, fullName: true, cpf: true, email: true, department: true, phone: true, active: true } satisfies Prisma.CollaboratorSelect;
const total = (items: { quantity: number; unitPriceSnapshot: Prisma.Decimal }[]) => items.reduce((sum, item) => sum.plus(item.unitPriceSnapshot.times(item.quantity)), new Prisma.Decimal(0));

export class PurchaseService {
  constructor(private readonly db: PrismaClient, private readonly authorize: () => Promise<{ ownerId: string }>) {}
  private async transaction<T>(work: (tx: Prisma.TransactionClient, ownerId: string) => Promise<T>) {
    const { ownerId } = await this.authorize();
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "Collaborator" WHERE "id" = ${ownerId} FOR SHARE`;
          const person = await tx.collaborator.findUnique({ where: { id: ownerId }, select: { active: true } });
          if (!person?.active) throw new PurchaseError("Seu acesso está inativo. Entre em contato com a TI.");
          return work(tx, ownerId);
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code) && attempt < 2) continue;
        throw error;
      }
    }
  }
  private async basket(tx: Prisma.TransactionClient, ownerId: string) {
    const cart = await tx.cart.upsert({ where: { collaboratorId: ownerId }, create: { collaboratorId: ownerId }, update: {}, select: { id: true } });
    await tx.$queryRaw`SELECT "id" FROM "Cart" WHERE "id" = ${cart.id} FOR UPDATE`;
    return tx.cart.findUniqueOrThrow({ where: { id: cart.id }, include: cartInclude });
  }
  private assertItems(cart: Basket) {
    if (!cart.items.length) throw new PurchaseError("Seu carrinho está vazio. Escolha os equipamentos antes de continuar.");
    for (const item of cart.items) {
      if (!isPublicProduct(item.product)) throw new PurchaseError(`${item.product.name} não está mais disponível no catálogo. Remova o item para continuar.`);
      const stock = item.product._count.units;
      if (item.quantity > stock) throw new PurchaseError(`O estoque de ${item.product.name} foi alterado. Atualmente há ${stock} ${stock === 1 ? "unidade disponível" : "unidades disponíveis"}. Ajuste o carrinho para continuar.`);
    }
  }
  private hash(cart: Basket) {
    return createHash("sha256").update(JSON.stringify([cart.collaboratorId, cart.revision, cart.items.map((item) => [item.productId, item.quantity, item.product.price.toFixed(2)])])).digest("hex");
  }
  private dto(cart: Basket) {
    const items = cart.items.map((item) => ({ productId: item.productId, name: item.product.name, quantity: item.quantity,
      unitPrice: item.product.price.toFixed(2), subtotal: item.product.price.times(item.quantity).toFixed(2), stock: item.product._count.units,
      available: isPublicProduct(item.product), image: item.product.images[0]?.url ?? "/images/equipment.svg", imageAlt: item.product.images[0]?.alt ?? item.product.name,
    }));
    return { revision: cart.revision, items, count: items.reduce((count, item) => count + item.quantity, 0), total: items.reduce((sum, item) => sum.plus(item.subtotal), new Prisma.Decimal(0)).toFixed(2) };
  }
  async getCart() {
    return this.transaction(async (tx, ownerId) => this.dto(await this.basket(tx, ownerId)));
  }
  async changeItem(input: unknown, mode: "add" | "set") {
    const data = cartLineSchema.parse(input);
    return this.transaction(async (tx, ownerId) => {
      const cart = await this.basket(tx, ownerId);
      if (cart.items.length >= 50 && !cart.items.some((item) => item.productId === data.productId)) throw new PurchaseError("Seu carrinho já tem 50 produtos diferentes.");
      const product = await tx.product.findUnique({ where: { id: data.productId }, select: cartProduct });
      if (!product || !isPublicProduct(product)) throw new PurchaseError("Este produto não está disponível no catálogo.");
      const previous = cart.items.find((item) => item.productId === data.productId)?.quantity ?? 0;
      const quantity = mode === "add" ? previous + data.quantity : data.quantity;
      quantitySchema.parse(quantity);
      if (quantity > product._count.units) throw new PurchaseError(`Há ${product._count.units} ${product._count.units === 1 ? "unidade disponível" : "unidades disponíveis"} de ${product.name}. Ajuste a quantidade.`);
      await tx.cartItem.upsert({ where: { cartId_productId: { cartId: cart.id, productId: product.id } }, create: { cartId: cart.id, productId: product.id, quantity }, update: { quantity } });
      await tx.cart.update({ where: { id: cart.id }, data: { revision: { increment: 1 }, checkoutToken: null, reviewHash: null, reviewedAt: null } });
      return { message: mode === "add" ? "Produto adicionado ao carrinho." : "Quantidade atualizada." };
    });
  }
  async removeItem(rawId: unknown) {
    const productId = idSchema.parse(rawId);
    return this.transaction(async (tx, ownerId) => {
      const cart = await this.basket(tx, ownerId);
      await tx.cartItem.deleteMany({ where: { cartId: cart.id, productId } });
      await tx.cart.update({ where: { id: cart.id }, data: { revision: { increment: 1 }, checkoutToken: null, reviewHash: null, reviewedAt: null } });
    });
  }
  async clearCart() {
    return this.transaction(async (tx, ownerId) => {
      const cart = await this.basket(tx, ownerId);
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { revision: { increment: 1 }, checkoutToken: null, reviewHash: null, reviewedAt: null } });
    });
  }
  async review() {
    return this.transaction(async (tx, ownerId) => {
      const cart = await this.basket(tx, ownerId);
      this.assertItems(cart);
      const settings = await tx.settings.findUnique({ where: { id: "fair" }, select: { active: true } });
      if (!settings?.active) throw new PurchaseError("A feira está temporariamente fechada para novas solicitações.");
      const checkoutToken = cart.checkoutToken && cart.reviewHash === this.hash(cart) && cart.reviewedAt && Date.now() - cart.reviewedAt.getTime() < 15 * 60 * 1000 ? cart.checkoutToken : randomUUID();
      await tx.cart.update({ where: { id: cart.id }, data: { checkoutToken, reviewHash: this.hash(cart), reviewedAt: new Date() } });
      const person = await tx.collaborator.findUniqueOrThrow({ where: { id: ownerId }, select: profileSelect });
      return { cart: this.dto(cart), checkoutToken, collaborator: { fullName: person.fullName, cpf: person.cpf, department: person.department } };
    });
  }
  async submit(input: unknown) {
    const { checkoutToken } = z.object({ checkoutToken: z.uuid() }).strict().parse(input);
    return this.transaction(async (tx, ownerId) => {
      // A repetição de um envio confirmado retorna a mesma solicitação, sem duplicá-la.
      const previous = await tx.purchaseRequest.findUnique({ where: { submissionKey: checkoutToken }, select: { id: true, collaboratorId: true, number: true } });
      if (previous) {
        if (previous.collaboratorId !== ownerId) throw new PurchaseError("Solicitação não encontrada.");
        return { id: previous.id, number: previous.number };
      }
      const cart = await this.basket(tx, ownerId);
      if (cart.checkoutToken !== checkoutToken || !cart.reviewedAt || Date.now() - cart.reviewedAt.getTime() > 15 * 60 * 1000) throw new PurchaseError("A conferência expirou ou o carrinho mudou. Confira os itens novamente antes de enviar.");
      this.assertItems(cart);
      if (cart.reviewHash !== this.hash(cart)) throw new PurchaseError("Os preços ou itens foram alterados. Volte ao carrinho e confira os valores atuais antes de enviar.");
      const settings = await tx.settings.findUnique({ where: { id: "fair" }, select: { active: true } });
      if (!settings?.active) throw new PurchaseError("A feira está temporariamente fechada para novas solicitações.");
      const request = await tx.purchaseRequest.create({ data: { collaboratorId: ownerId, submissionKey: checkoutToken, status: "PENDING",
        items: { create: cart.items.map((item) => ({ productId: item.productId, quantity: item.quantity, unitPriceSnapshot: item.product.price })) },
      }, select: { id: true, number: true } });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { revision: { increment: 1 }, checkoutToken: null, reviewHash: null, reviewedAt: null } });
      return request;
    });
  }
  async account() {
    return this.transaction(async (tx, ownerId) => {
      const profile = await tx.collaborator.findUniqueOrThrow({ where: { id: ownerId }, select: profileSelect });
      const requests = await tx.purchaseRequest.findMany({ where: { collaboratorId: ownerId }, include: { items: { select: { quantity: true, unitPriceSnapshot: true } } }, orderBy: { number: "desc" } });
      const sales = await tx.sale.findMany({ where: { collaboratorId: ownerId, status: "COMPLETED" }, include: { snapshot: true, termRevisions: { orderBy: { number: "desc" }, take: 1, select: { number: true, snapshot: true } }, documents: { select: { id: true, fileName: true, type: true, termRevision: { select: { number: true } } } }, order: { select: { termRevisions: { orderBy: { number: "desc" }, take: 1, select: { number: true, snapshot: true } }, documents: { select: { id: true, fileName: true, type: true, termRevision: { select: { number: true } } } } } } }, orderBy: { number: "desc" } });
      return { profile, sales: sales.map(withOrderDocuments), requests: requests.map((request) => ({ id: request.id, number: request.number, status: request.status, createdAt: request.createdAt, completedAt: request.completedAt, itemCount: request.items.reduce((sum, item) => sum + item.quantity, 0), total: total(request.items).toFixed(2) })) };
    });
  }
  async requestDetail(rawId: unknown) {
    const id = idSchema.parse(rawId);
    return this.transaction(async (tx, ownerId) => {
      const request = await tx.purchaseRequest.findFirst({ where: { id, collaboratorId: ownerId }, include: {
        collaborator: { select: { fullName: true, department: true } },
        items: { include: { product: { select: { name: true } } }, orderBy: { productId: "asc" } },
      } });
      if (!request) return null;
      const settings = await tx.settings.findUnique({ where: { id: "fair" }, select: { itWhatsapp: true } });
      const items = request.items.map((item) => ({ name: item.product.name, quantity: item.quantity, unitPrice: item.unitPriceSnapshot.toFixed(2) }));
      const sum = total(request.items).toFixed(2);
      return { id: request.id, number: request.number, status: request.status, createdAt: request.createdAt, completedAt: request.completedAt, collaborator: request.collaborator,
        items, total: sum, whatsapp: whatsappLink(settings?.itWhatsapp ?? null, { number: request.number, collaborator: request.collaborator, items, total: sum }) };
    });
  }
}

export function purchaseErrorMessage(error: unknown) {
  if (error instanceof PurchaseError) return error.message;
  if (error instanceof z.ZodError) return "Confira os itens e informe quantidades inteiras entre 1 e 999. Valores de preço não são aceitos no envio.";
  return "Não foi possível concluir. Tente novamente em instantes; se já enviou, confira suas solicitações antes de repetir.";
}
