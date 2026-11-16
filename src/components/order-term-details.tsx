import type { OrderTerm } from "@/lib/order-term";
import { SnapshotDetails } from "./sale-snapshot";
import { formatMoney } from "@/lib/catalog";
import { requestCode } from "@/lib/request-utils";

export function OrderTermDetails({ term }: { term: OrderTerm }) {
  return <><section className="panel"><h2>Termo do pedido {requestCode(term.requestNumber)}</h2><p>{term.items.length} equipamentos · Total <strong>{formatMoney(term.payment.total)}</strong></p><p>O pagamento abaixo corresponde ao pedido inteiro.</p></section><SnapshotDetails snapshot={term.header} hideEquipment />{term.items.map((item, index) => <section className="panel" key={index}><h2>Equipamento {index + 1}: {item.equipmentName}</h2><dl className="unit-details">{[["Marca / Modelo", `${item.equipmentBrand} / ${item.equipmentModel}`], ["Patrimônio", item.equipmentAssetNumber], ["Série", item.equipmentSerial], ["Acessórios", item.equipmentAccessories], ["Conservação", item.equipmentCondition], ["Funcionamento", item.equipmentOperatingCondition], ["Defeitos informados", item.equipmentDefects], ["Valor", formatMoney(item.totalValue)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl></section>)}</>;
}
