"use client";
import { useActionState, useState } from "react";
import { prepareSale, confirmSale, type SaleFormState } from "@/app/actions/sales";
import { SalePaymentFields } from "./sale-payment-fields";
import type { ConversionInput } from "@/lib/sale-validation";
import { normalizePayment, updatePayment, type PaymentDraft } from "@/lib/installments";

type UnitChoice = { id: string; assetNumber: string | null; serialNumber: string | null; accessories: string; condition: string; operatingCondition: string; knownDefects: string };
export function ConversionForm({ requestItemId, quantity, price, units, people, today }: { requestItemId: string; quantity: number; price: string; units: UnitChoice[]; people: { id: string; name: string; role: string }[]; today: string }) {
  const [input, setInput] = useState<ConversionInput>({ requestItemId, saleDate: today, representativeId: "", witnessId: "", units: Array.from({ length: quantity }, () => ({ equipmentUnitId: "", payment: { totalValue: price, installmentBalance: "0.00", installmentCount: 0, installmentValue: "0.00", firstInstallmentDate: "", paymentMethod: "PIX" } })) });
  const [manual, setManual] = useState<Record<number, boolean>>({});
  const [state, action, pending] = useActionState(async (previous: SaleFormState, form: FormData) => { form.set("payload", JSON.stringify({ ...input, units: input.units.map((unit) => ({ ...unit, payment: normalizePayment(unit.payment) })) })); return prepareSale(previous, form); }, {});
  function payment(index: number, field: keyof PaymentDraft, value: string | number) {
    if (field === "installmentBalance" || field === "installmentCount") setManual((current) => ({ ...current, [index]: false }));
    setInput((current) => ({ ...current, units: current.units.map((unit, i) => i === index ? { ...unit, payment: updatePayment(unit.payment, field, value) } : unit) }));
  }
  return <form action={action} className="form-stack" aria-busy={pending}><fieldset disabled={pending} className="form-stack">
    <section className="panel form-stack"><h2>Data e responsáveis</h2><label>Data da venda *<input type="date" value={input.saleDate} required onChange={(e) => setInput({ ...input, saleDate: e.target.value })} /></label><div className="form-grid">{([["representativeId", "Representante"], ["witnessId", "Testemunha"]] as const).map(([key, label]) => <label key={key}>{label} *<select required value={input[key]} onChange={(e) => setInput({ ...input, [key]: e.target.value })}><option value="">Selecione uma pessoa ativa</option>{people.map((person) => <option key={person.id} value={person.id} disabled={input[key === "representativeId" ? "witnessId" : "representativeId"] === person.id}>{person.name} · {person.role}</option>)}</select></label>)}</div><p className="field-help">Selecione representante e testemunha diferentes. Os cadastros serão revalidados na confirmação.</p></section>
    {input.units.map((selection, index) => { const unit = units.find((item) => item.id === selection.equipmentUnitId); return <section className="panel form-stack" key={index}><h2>Equipamento {index + 1} de {quantity}</h2><label>Unidade física disponível *<select value={selection.equipmentUnitId} required onChange={(e) => setInput({ ...input, units: input.units.map((item, i) => i === index ? { ...item, equipmentUnitId: e.target.value } : item) })}><option value="">Selecione uma unidade</option>{units.map((item) => <option key={item.id} value={item.id} disabled={input.units.some((selected, i) => i !== index && selected.equipmentUnitId === item.id)}>{[item.assetNumber ? `Patrimônio ${item.assetNumber}` : "", item.serialNumber ? `Série ${item.serialNumber}` : ""].filter(Boolean).join(" / ")} · {item.condition}</option>)}</select></label>
      {unit && <dl className="unit-details">{[["Patrimônio", unit.assetNumber], ["Série", unit.serialNumber], ["Conservação", unit.condition], ["Acessórios", unit.accessories], ["Funcionamento", unit.operatingCondition], ["Defeitos informados", unit.knownDefects]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Não informado"}</dd></div>)}</dl>}
      <h3>Condições de pagamento desta unidade</h3><p className="field-help">Cada unidade gera uma venda e um termo individuais. O valor inicial é o preço capturado na solicitação e pode ser ajustado pela TI.</p>
      <SalePaymentFields payment={selection.payment} manual={manual[index] ?? false} onChange={(field, value) => payment(index, field, value)} onManualChange={(value) => setManual((current) => ({ ...current, [index]: value }))} />
    </section>; })}
    </fieldset>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}<button className="button" disabled={pending || units.length < quantity || people.length < 2}>{pending ? "Preparando conferência…" : "Revisar dados da venda"}</button><p className="field-help">Selecionar unidades e revisar não altera estoque. A baixa acontece apenas na confirmação final.</p></form>;
}

export function ConfirmSaleForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(confirmSale, {});
  return <form action={action} className="panel form-stack"><input type="hidden" name="conversionId" value={id} /><p className="notice">Ao confirmar, as unidades selecionadas serão marcadas como vendidas e os dados dos termos serão congelados. Revise cuidadosamente.</p><label className="checkbox-field"><input name="acknowledged" type="checkbox" required disabled={pending} />Conferi os dados e confirmo a venda e a baixa das unidades.</label>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}<button className="button" disabled={pending}>{pending ? "Concluindo vendas e gerando termos…" : "Confirmar venda e gerar termo"}</button></form>;
}
