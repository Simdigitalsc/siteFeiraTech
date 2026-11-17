import "server-only";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { categories, listParams } from "./admin-validation";
import { Prisma } from "@prisma/client";

export type AdminParams = ReturnType<typeof listParams>;
const collaboratorSelect = { id: true, fullName: true, cpf: true, email: true, department: true, phone: true, active: true, updatedAt: true } satisfies Prisma.CollaboratorSelect;
const contains = (value: string) => ({ contains: value, mode: "insensitive" as const });
const pageInfo = (total: number, input: AdminParams) => {
  const pages = Math.max(1, Math.ceil(total / input.pageSize));
  const page = Math.min(input.page, pages);
  return { page, pages, total, skip: (page - 1) * input.pageSize, take: input.pageSize };
};

export async function getAdminDashboard() {
  await requireAdmin();
  const [products, available, sold, exhausted, collaborators] = await Promise.all([
    db.product.count(), db.equipmentUnit.count({ where: { status: "AVAILABLE" } }),
    db.equipmentUnit.count({ where: { status: "SOLD" } }),
    db.product.count({ where: { active: true, units: { none: { status: "AVAILABLE" } } } }),
    db.collaborator.count({ where: { active: true } }),
  ]);
  return { products, available, sold, exhausted, collaborators };
}
export async function getAdminProducts() {
  return (await listAdminProducts(listParams({}))).items;
}
export async function listAdminProducts(input: AdminParams) {
  await requireAdmin();
  const where: Prisma.ProductWhereInput = {
    ...(input.q ? { OR: [{ name: contains(input.q) }, { brand: contains(input.q) }, { model: contains(input.q) }] } : {}),
    ...(Object.hasOwn(categories, input.category) ? { category: input.category as keyof typeof categories } : {}),
    ...(input.status === "active" ? { active: true } : input.status === "inactive" ? { active: false } : input.status === "exhausted" ? { units: { none: { status: "AVAILABLE" } } } : {}),
  };
  const pagination = pageInfo(await db.product.count({ where }), input);
  const products = await db.product.findMany({ where, skip: pagination.skip, take: pagination.take,
    include: { images: { orderBy: { position: "asc" }, take: 1 }, _count: { select: { units: true } } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
  const counts = await db.equipmentUnit.groupBy({ by: ["productId"], where: { productId: { in: products.map((p) => p.id) }, status: "AVAILABLE" }, _count: true });
  return { ...pagination, items: products.map((p) => ({ ...p, available: counts.find((count) => count.productId === p.id)?._count ?? 0 })) };
}
export async function listAdminCollaborators(input: AdminParams) {
  await requireAdmin();
  const digits = input.q.replace(/\D/g, "");
  const where: Prisma.CollaboratorWhereInput = {
    ...(input.q ? { OR: [{ fullName: contains(input.q) }, { email: contains(input.q) }, { department: contains(input.q) }, ...(digits ? [{ cpf: { contains: digits } }, { phone: { contains: digits } }] : [])] } : {}),
    ...(input.status === "active" ? { active: true } : input.status === "inactive" ? { active: false } : {}),
  };
  const pagination = pageInfo(await db.collaborator.count({ where }), input);
  return { ...pagination, items: await db.collaborator.findMany({ where, select: collaboratorSelect, skip: pagination.skip, take: pagination.take, orderBy: [{ fullName: "asc" }, { id: "asc" }] }) };
}
export async function listAdminPeople(input: AdminParams) {
  await requireAdmin();
  const digits = input.q.replace(/\D/g, "");
  const where: Prisma.AuthorizedPersonWhereInput = {
    ...(input.q ? { OR: [{ name: contains(input.q) }, { role: contains(input.q) }, ...(digits ? [{ cpf: { contains: digits } }] : [])] } : {}),
    ...(input.status === "active" ? { active: true } : input.status === "inactive" ? { active: false } : {}),
  };
  const pagination = pageInfo(await db.authorizedPerson.count({ where }), input);
  return { ...pagination, items: await db.authorizedPerson.findMany({ where, skip: pagination.skip, take: pagination.take, orderBy: [{ name: "asc" }, { id: "asc" }] }) };
}
export async function getAdminProduct(id: string) {
  await requireAdmin();
  return db.product.findUnique({ where: { id }, include: { images: { orderBy: { position: "asc" } }, _count: { select: { units: true } } } });
}
export async function listAdminUnits(productId: string, input: AdminParams) {
  await requireAdmin();
  const where: Prisma.EquipmentUnitWhereInput = { productId,
    ...(input.q ? { OR: [{ assetNumber: contains(input.q) }, { serialNumber: contains(input.q) }, { condition: contains(input.q) }] } : {}),
    ...(["AVAILABLE", "INACTIVE", "SOLD", "RESERVED"].includes(input.status) ? { status: input.status as "AVAILABLE" | "INACTIVE" | "SOLD" | "RESERVED" } : {}),
  };
  const pagination = pageInfo(await db.equipmentUnit.count({ where }), input);
  const [items, available] = await Promise.all([
    db.equipmentUnit.findMany({ where, skip: pagination.skip, take: pagination.take, orderBy: [{ createdAt: "desc" }, { id: "asc" }] }),
    db.equipmentUnit.count({ where: { productId, status: "AVAILABLE" } }),
  ]);
  return { ...pagination, available, items };
}
export async function getAdminUnit(productId: string, id: string) {
  await requireAdmin();
  return db.equipmentUnit.findFirst({ where: { id, productId } });
}
export async function getAdminCollaborator(id: string) {
  await requireAdmin();
  return db.collaborator.findUnique({ where: { id }, select: { ...collaboratorSelect,
    requests: { include: { items: { include: { product: { select: { name: true } } } } }, orderBy: { createdAt: "desc" } },
    sales: { include: { snapshot: true, termRevisions: { orderBy: { number: "desc" }, take: 1, select: { number: true, snapshot: true } }, documents: { select: { id: true, fileName: true, type: true, termRevision: { select: { number: true } } } }, order: { select: { termRevisions: { orderBy: { number: "desc" }, take: 1, select: { number: true, snapshot: true } }, documents: { select: { id: true, fileName: true, type: true, termRevision: { select: { number: true } } } } } } }, orderBy: { saleDate: "desc" } },
  } });
}
export async function getAdminPerson(id: string) {
  await requireAdmin();
  return db.authorizedPerson.findUnique({ where: { id } });
}
export async function getAdminSales() {
  await requireAdmin();
  return db.sale.findMany({ include: { snapshot: true, collaborator: { select: { fullName: true } }, equipmentUnit: { select: { assetNumber: true, serialNumber: true, product: { select: { name: true } } } }, _count: { select: { documents: true } } }, orderBy: { saleDate: "desc" }, take: 100 });
}
export async function getAdminSettings() {
  await requireAdmin();
  return db.settings.findUnique({ where: { id: "fair" } });
}
