import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminUnit } from "@/lib/admin";
import { formatEquipmentIdentifier } from "@/lib/equipment";
import { unitStatuses } from "@/lib/admin-validation";
export default async function UnitDetail({ params }: { params: Promise<{ id: string; unitId: string }> }) {
  const { id, unitId } = await params;
  const unit = await getAdminUnit(id, unitId);
  if (!unit) notFound();
  return <><Link className="back-link" href={`/admin/produtos/${id}/unidades`}>← Unidades</Link><h1>{formatEquipmentIdentifier(unit)}</h1><section className="panel"><dl className="unit-details">{[["Patrimônio", unit.assetNumber], ["Número de série", unit.serialNumber], ["Status", unitStatuses[unit.status]], ["Acessórios", unit.accessories], ["Conservação", unit.condition], ["Funcionamento", unit.operatingCondition], ["Defeitos conhecidos", unit.knownDefects]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl>{["AVAILABLE", "INACTIVE"].includes(unit.status) && <Link className="button" href={`/admin/produtos/${id}/unidades/${unitId}/editar`}>Editar unidade</Link>}</section></>;
}
