import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { isPublicProduct } from "./request-utils";

export const categoryLabels = { MONITOR: "Monitores", DESKTOP: "Desktops", CELLPHONE: "Celulares" } as const;
const productSelect = {
  id: true, name: true, category: true, brand: true, model: true, price: true,
  description: true, specifications: true, active: true, published: true,
  images: { select: { id: true, url: true, alt: true, position: true }, orderBy: { position: "asc" as const } },
  _count: { select: { units: { where: { status: "AVAILABLE" as const } } } },
} satisfies Prisma.ProductSelect;

export async function getCatalog() {
  try {
    const products = await db.product.findMany({ where: { active: true, published: true }, select: productSelect, orderBy: { createdAt: "asc" } });
    return { products: products.filter(isPublicProduct), unavailable: false };
  } catch {
    return { products: [], unavailable: true };
  }
}
export async function getProduct(id: string) {
  const product = await db.product.findFirst({ where: { id, active: true, published: true }, select: productSelect });
  return product && isPublicProduct(product) ? product : null;
}
export function formatMoney(value: number | string | { toString(): string }) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
}
