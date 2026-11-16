import { formatMoney } from "@/lib/catalog";
import { maskCpf } from "@/lib/request-utils";
import { formatDate, paymentLabels } from "@/lib/sale-utils";
import type { TermSnapshot } from "@/lib/term-pdf";
import { installmentDescription } from "@/lib/installments";

export function SnapshotDetails({ snapshot, hideEquipment = false }: { snapshot: TermSnapshot; hideEquipment?: boolean }) {
  const groups = [
    ["Colaborador", [["Nome", snapshot.collaboratorName], ["CPF", maskCpf(snapshot.collaboratorCpf)]]],
    ["Equipamento", [["Produto", snapshot.equipmentName], ["Marca / Modelo", `${snapshot.equipmentBrand} / ${snapshot.equipmentModel}`], ["Patrimônio", snapshot.equipmentAssetNumber], ["Número de série", snapshot.equipmentSerial], ["Acessórios", snapshot.equipmentAccessories], ["Conservação", snapshot.equipmentCondition], ["Funcionamento", snapshot.equipmentOperatingCondition], ["Defeitos informados", snapshot.equipmentDefects]]],
    ["Pagamento", [["Valor total", formatMoney(snapshot.totalValue)], ["Saldo a parcelar", formatMoney(snapshot.installmentBalance)], ["Parcelamento", installmentDescription(snapshot.installmentCount, snapshot.installmentValue, snapshot.lastInstallmentValue)], ["Primeira parcela", snapshot.firstInstallmentDate ? formatDate(snapshot.firstInstallmentDate) : "Não se aplica"], ["Forma", paymentLabels[snapshot.paymentMethod]], ["Data da venda", formatDate(snapshot.saleDate)]]],
    ["Responsáveis", [["Representante", `${snapshot.representativeName} · ${snapshot.representativeRole}`], ["Testemunha", snapshot.witnessName], ...(snapshot.legacyWitness2Name ? [["Segunda testemunha do termo original (legado)", snapshot.legacyWitness2Name]] : [])]],
    ["Empresa", [["Nome", snapshot.companyName], ["Cidade / Estado", `${snapshot.companyCity}/${snapshot.companyState}`]]],
  ] as const;
  return <div className="snapshot-grid">{groups.filter(([title]) => !hideEquipment || title !== "Equipamento").map(([title, rows]) => <section className="panel" key={title}><h2>{title}</h2><dl className="unit-details">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl></section>)}</div>;
}
