import { formatMoney } from "@/lib/catalog";
import { maskCpf } from "@/lib/request-utils";
import { formatDate, paymentLabels } from "@/lib/sale-utils";
import type { TermSnapshot } from "@/lib/term-pdf";

export function SnapshotDetails({ snapshot }: { snapshot: TermSnapshot }) {
  const groups = [
    ["Colaborador", [["Nome", snapshot.collaboratorName], ["CPF", maskCpf(snapshot.collaboratorCpf)]]],
    ["Equipamento", [["Produto", snapshot.equipmentName], ["Marca / Modelo", `${snapshot.equipmentBrand} / ${snapshot.equipmentModel}`], ["Patrimônio", snapshot.equipmentAssetNumber], ["Número de série", snapshot.equipmentSerial], ["Acessórios", snapshot.equipmentAccessories], ["Conservação", snapshot.equipmentCondition], ["Funcionamento", snapshot.equipmentOperatingCondition], ["Defeitos informados", snapshot.equipmentDefects]]],
    ["Pagamento", [["Valor total", formatMoney(snapshot.totalValue)], ["Saldo a parcelar", formatMoney(snapshot.installmentBalance)], ["Parcelas", String(snapshot.installmentCount)], ["Valor da parcela", formatMoney(snapshot.installmentValue)], ["Primeira parcela", snapshot.firstInstallmentDate ? formatDate(snapshot.firstInstallmentDate) : "Não se aplica"], ["Forma", paymentLabels[snapshot.paymentMethod]], ["Data da venda", formatDate(snapshot.saleDate)]]],
    ["Responsáveis", [["Representante", `${snapshot.representativeName} · ${snapshot.representativeRole}`], ["Testemunha 1", snapshot.witness1Name], ["Testemunha 2", snapshot.witness2Name]]],
    ["Empresa", [["Nome", snapshot.companyName], ["Cidade / Estado", `${snapshot.companyCity}/${snapshot.companyState}`]]],
  ] as const;
  return <div className="snapshot-grid">{groups.map(([title, rows]) => <section className="panel" key={title}><h2>{title}</h2><dl className="unit-details">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl></section>)}</div>;
}
