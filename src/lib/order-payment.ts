import { centsMoney, installmentPlan, moneyCents } from "./installments";

// Rateio inteiro e determinístico. Cada linha e cada parcela fecham em centavos.
export function allocateCents(amount: bigint, weights: bigint[]): bigint[] {
  const total = weights.reduce((sum, value) => sum + value, BigInt(0));
  if (amount < BigInt(0) || weights.some(value => value < BigInt(0)) || amount > total) throw new Error("Rateio inválido.");
  if (!total) return weights.map(() => BigInt(0));
  const result = weights.map(value => amount * value / total);
  const ranked = weights.map((value, index) => ({ index, remainder: amount * value % total })).sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  const remainder = Number(amount - result.reduce((sum, value) => sum + value, BigInt(0)));
  for (let i = 0; i < remainder; i++) result[ranked[i].index]++;
  return result;
}

export function orderPayment(values: string[], count: number) {
  const amounts = values.map(value => moneyCents(value));
  if (amounts.some(value => value === null) || !Number.isInteger(count) || count < 0 || count > 999) throw new Error("Confira os valores e a quantidade de parcelas.");
  const totals = amounts as bigint[];
  const total = totals.reduce((sum, value) => sum + value, BigInt(0));
  if (total > BigInt("999999999999")) throw new Error("O total supera o limite permitido.");
  const plan = count ? installmentPlan(centsMoney(total), count) : null;
  if (count && !plan) throw new Error("O total deve permitir parcelas de pelo menos um centavo.");
  const remaining = [...totals];
  const rows: string[][] = totals.map(() => []);
  if (plan) for (let i = 0; i < count; i++) {
    const column = allocateCents(moneyCents(i === count - 1 ? plan.lastValue : plan.value)!, remaining);
    column.forEach((amount, index) => { rows[index].push(centsMoney(amount)); remaining[index] -= amount; });
  }
  return { total: centsMoney(total), count, value: plan?.value ?? "0.00", lastValue: plan?.lastValue ?? null, rows };
}
