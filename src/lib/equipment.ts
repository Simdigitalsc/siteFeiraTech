export function formatEquipmentIdentifier(unit: { assetNumber: string | null; serialNumber: string | null }): string {
  return unit.assetNumber ? `Patrimônio ${unit.assetNumber}` : unit.serialNumber ? `Série ${unit.serialNumber}` : "Identificador não informado";
}
