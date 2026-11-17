import { allocateCents } from "./order-payment";
import { centsMoney, installmentPlan, moneyCents } from "./installments";
import type { RevisionPayment } from "./term-revision-validation";

export type ScheduledPayment = { number: number; dueDate: string; amount: string };
export function monthlyDate(date: string, offset: number) {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + offset, Math.min(day, lastDay))).toISOString().slice(0, 10);
}
export function revisionSchedule(payment: RevisionPayment, saleDate: string, unitValues: string[]) {
  const total = moneyCents(payment.totalValue)!, balance = moneyCents(payment.installmentBalance)!;
  const remaining = unitValues.map(value => moneyCents(value)!);
  if (remaining.reduce((sum, value) => sum + value, BigInt(0)) !== total) throw new Error("O total das unidades não corresponde ao total da venda.");
  const global: ScheduledPayment[] = [];
  if (!balance) global.push({ number: 1, dueDate: saleDate, amount: centsMoney(total) });
  else {
    const plan = installmentPlan(payment.installmentBalance, payment.installmentCount, payment.installmentValue);
    if (!plan) throw new Error("Parcelamento inválido.");
    if (total > balance) global.push({ number: 0, dueDate: saleDate, amount: centsMoney(total - balance) });
    for (let i = 0; i < payment.installmentCount; i++) global.push({ number: i + 1, dueDate: monthlyDate(payment.firstInstallmentDate, i), amount: i === payment.installmentCount - 1 ? plan.lastValue : plan.value });
  }
  const units: ScheduledPayment[][] = remaining.map(() => []);
  for (const row of global) allocateCents(moneyCents(row.amount)!, remaining).forEach((amount, index) => {
    units[index].push({ ...row, amount: centsMoney(amount) }); remaining[index] -= amount;
  });
  return { global, units };
}
