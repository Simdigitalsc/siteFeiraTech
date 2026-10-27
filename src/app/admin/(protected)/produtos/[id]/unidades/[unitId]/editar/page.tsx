import { notFound } from "next/navigation";
import { getAdminUnit } from "@/lib/admin";
import { UnitForm } from "@/components/admin/forms";
export default async function EditUnit({ params }: { params: Promise<{ id: string; unitId: string }> }) {
  const { id, unitId } = await params;
  const unit = await getAdminUnit(id, unitId);
  if (!unit) notFound();
  if (unit.status === "SOLD" || unit.status === "RESERVED") return <><h1>Unidade protegida</h1><p className="notice">Unidades vendidas ou reservadas não podem ser editadas pelo formulário comum.</p></>;
  return <><h1>Editar unidade física</h1><UnitForm productId={id} initial={{ id: unit.id, version: unit.updatedAt.toISOString(), serialNumber: unit.serialNumber, assetNumber: unit.assetNumber, accessories: unit.accessories, condition: unit.condition, operatingCondition: unit.operatingCondition, knownDefects: unit.knownDefects, status: unit.status }} /></>;
}
