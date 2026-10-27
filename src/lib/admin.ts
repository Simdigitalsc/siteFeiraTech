import "server-only";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function getAdminDashboard() {
  await requireAdmin();
  const [products, available, sold, collaborators] = await Promise.all([
    db.product.count(), db.equipmentUnit.count({ where: { status: "AVAILABLE", product: { active: true } } }),
    db.equipmentUnit.count({ where: { status: "SOLD" } }), db.collaborator.count({ where: { active: true } }),
  ]);
  return { products, available, sold, collaborators };
}
export async function getAdminProducts() {
  await requireAdmin();
  return db.product.findMany({ select: { id: true, name: true, category: true, model: true, price: true, active: true, _count: { select: { units: { where: { status: "AVAILABLE" } } } } }, orderBy: { createdAt: "desc" } });
}
export async function getAdminCollaborators() {
  await requireAdmin();
  return db.collaborator.findMany({ select: { id: true, fullName: true, email: true, department: true, active: true }, orderBy: { fullName: "asc" } });
}
export async function getAdminAuthorizedPeople() {
  await requireAdmin();
  return db.authorizedPerson.findMany({ select: { id: true, name: true, role: true, active: true }, orderBy: { name: "asc" } });
}
export async function getAdminSales() {
  await requireAdmin();
  return db.sale.findMany({ include: { snapshot: true, collaborator: { select: { fullName: true } }, equipmentUnit: { select: { assetNumber: true, serialNumber: true, product: { select: { name: true } } } }, _count: { select: { documents: true } } }, orderBy: { saleDate: "desc" }, take: 100 });
}
export async function getAdminSettings() {
  await requireAdmin();
  return db.settings.findUnique({ where: { id: "fair" } });
}
