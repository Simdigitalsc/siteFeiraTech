import { newPaymentMethods, paymentLabels } from "@/lib/sale-utils";
import { installmentPlan, moneyCents, type PaymentDraft } from "@/lib/installments";

export function SalePaymentFields({ payment, manual, onChange, onManualChange, totalReadOnly = false, legacyMethod }: {
  payment: PaymentDraft; manual: boolean;
  onChange: (field: keyof PaymentDraft, value: string | number) => void;
  onManualChange: (value: boolean) => void;
  totalReadOnly?: boolean; legacyMethod?: string;
}) {
  const parcelled = (moneyCents(payment.installmentBalance) ?? BigInt(0)) > BigInt(0);
  const plan = installmentPlan(payment.installmentBalance, payment.installmentCount, payment.installmentValue);
  const brl = (value: string) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
  return <>
    <div className="form-grid">
      {([["totalValue", "Valor total (R$)"], ["installmentBalance", "Saldo a parcelar (R$)"]] as const).map(([key, label]) => <label key={key}>{label} *<input name={key} required readOnly={key === "totalValue" && totalReadOnly} inputMode="decimal" value={payment[key].replace(".", ",")} onChange={(e) => onChange(key, e.target.value)} /></label>)}
      <label>Quantidade de parcelas{parcelled && " *"}<input name="installmentCount" required={parcelled} disabled={!parcelled} type="number" min={parcelled ? 1 : 0} max={999} value={payment.installmentCount} onChange={(e) => onChange("installmentCount", Number(e.target.value))} /></label>
      <label>Valor da parcela (R$){parcelled && " *"}<input name="installmentValue" required={parcelled} disabled={!parcelled} readOnly={!manual} inputMode="decimal" value={payment.installmentValue.replace(".", ",")} onChange={(e) => onChange("installmentValue", e.target.value)} /></label>
      <label>Primeira parcela{parcelled && " *"}<input name="firstInstallmentDate" type="date" disabled={!parcelled} required={parcelled} value={payment.firstInstallmentDate} onChange={(e) => onChange("firstInstallmentDate", e.target.value)} /></label>
      <label>Forma de pagamento *<select name="paymentMethod" required value={payment.paymentMethod} onChange={(e) => onChange("paymentMethod", e.target.value)}>{newPaymentMethods.map((method) => <option key={method} value={method}>{paymentLabels[method]}</option>)}{(legacyMethod === "CASH" || legacyMethod === "BANK_TRANSFER") && <option value={legacyMethod}>{paymentLabels[legacyMethod]} (legado)</option>}</select></label>
    </div>
    {!parcelled ? <p className="notice">Não há saldo parcelado nesta venda.</p> : <><label className="checkbox-field"><input type="checkbox" checked={manual} onChange={(e) => { onManualChange(e.target.checked); if (!e.target.checked) onChange("installmentCount", payment.installmentCount); }} />Ajustar manualmente o arredondamento da parcela</label><p className="field-help" aria-live="polite">{plan ? `Valor calculado: ${brl(plan.value)}. Última parcela: ${brl(plan.lastValue)}. A diferença de centavos fica na última parcela, fechando exatamente o saldo.` : "Confira saldo, quantidade e valor. Todas as parcelas devem ser positivas; o ajuste manual permite somente diferenças de arredondamento."}</p></>}
  </>;
}
