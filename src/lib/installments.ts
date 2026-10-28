// Valores monetários são calculados em centavos inteiros, também no navegador.
export function moneyCents(value: string): bigint | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}
export const centsMoney = (cents: bigint) => `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, "0")}`;
export function installmentPlan(balance: string, count: number, value?: string) {
  const cents = moneyCents(balance);
  if (cents === null || cents <= BigInt(0) || !Number.isInteger(count) || count < 1 || count > 999) return null;
  const n = BigInt(count);
  const base = value === undefined ? cents / n : moneyCents(value);
  if (base === null || base <= BigInt(0)) return null;
  const last = cents - base * (n - BigInt(1));
  const residual = last - base;
  // Ajuste manual limitado ao arredondamento de centavos, com última parcela positiva.
  if (last <= BigInt(0) || (residual < BigInt(0) ? -residual : residual) > n - BigInt(1)) return null;
  return { value: centsMoney(base), lastValue: centsMoney(last), residualCents: Number(residual) };
}
export type PaymentDraft = { totalValue: string; installmentBalance: string; installmentCount: number; installmentValue: string; firstInstallmentDate: string; paymentMethod: string };
export function normalizePayment<T extends PaymentDraft>(payment: T): T {
  return moneyCents(payment.installmentBalance) === BigInt(0) ? { ...payment, installmentCount: 0, installmentValue: "0.00", firstInstallmentDate: "" } : payment;
}
export function updatePayment<T extends PaymentDraft>(current: T, field: keyof PaymentDraft, value: string | number): T {
  let next = normalizePayment({ ...current, [field]: value });
  if (field === "installmentBalance" || field === "installmentCount") {
    if ((moneyCents(next.installmentBalance) ?? BigInt(0)) > BigInt(0)) {
      if (next.installmentCount < 1) next = { ...next, installmentCount: 1 };
      const plan = installmentPlan(next.installmentBalance, next.installmentCount);
      next = { ...next, installmentValue: plan?.value ?? "0.00" };
    }
  }
  return next;
}
export function installmentDescription(count: number, value: { toString(): string }, last?: { toString(): string } | null) {
  const money = (v: { toString(): string }) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v.toString()));
  if (!count) return "Pagamento integral";
  if (last && moneyCents(last.toString()) !== moneyCents(value.toString())) return `${count - 1} × ${money(value)} + última de ${money(last)}`;
  return `${count} parcelas de ${money(value)}`;
}
