import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";

export const categoryLabels = { MONITOR: "Monitores", DESKTOP: "Desktops", CELLPHONE: "Celulares" } as const;
const productSelect = {
  id: true, name: true, category: true, brand: true, model: true, price: true,
  description: true, specifications: true,
  images: { orderBy: { position: "asc" as const } },
  units: { where: { status: "AVAILABLE" as const }, select: {
    id: true, assetNumber: true, serialNumber: true, accessories: true, condition: true, knownDefects: true, operatingCondition: true,
  } },
  _count: { select: { units: { where: { status: "AVAILABLE" as const } } } },
} satisfies Prisma.ProductSelect;

export async function getCatalog() {
  try {
    const products = await db.product.findMany({ where: { active: true }, select: productSelect, orderBy: { createdAt: "asc" } });
    return { products, unavailable: false };
  } catch {
    return { products: [], unavailable: true };
  }
}
export async function getProduct(id: string) {
  return db.product.findFirst({ where: { id, active: true }, select: productSelect });
}
export function formatMoney(value: number | string | { toString(): string }) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
}
