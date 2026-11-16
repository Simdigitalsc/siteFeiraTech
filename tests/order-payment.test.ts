import { test } from "node:test";
import assert from "node:assert/strict";
import { orderPayment } from "../src/lib/order-payment";
import { moneyCents } from "../src/lib/installments";
import { orderSaleSchema } from "../src/lib/order-sale-validation";

test("pedido R$ 534,00: soma dos produtos e parcelas calculadas sobre o total", () => {
  const plan = orderPayment(["70", "64", "400"], 3);
  assert.equal(plan.total, "534.00"); assert.equal(plan.value, "178.00"); assert.equal(plan.lastValue, "178.00");
});
test("rateio fecha cada equipamento e cada parcela, incluindo arredondamento e valores pequenos", () => {
  for (const [values, count] of [[["33.33", "33.33", "33.34"], 3], [["0.01", "0.01", "0.01"], 3], [["0", "0.10", "3.01"], 5], [["70", "64", "400"], 7]] as const) {
    const plan = orderPayment([...values], count);
    plan.rows.forEach((row, index) => assert.equal(row.reduce((sum, value) => sum + moneyCents(value)!, BigInt(0)), moneyCents(values[index])));
    for (let index = 0; index < count; index++) assert.equal(plan.rows.reduce((sum, row) => sum + moneyCents(row[index])!, BigInt(0)), moneyCents(index === count - 1 ? plan.lastValue! : plan.value));
  }
  const residual = orderPayment(["70", "30"], 3);
  assert.equal(residual.value, "33.33"); assert.equal(residual.lastValue, "33.34");
});
test("pagamento integral e validação server-side do pedido", () => {
  const plan = orderPayment(["70", "64", "400"], 0);
  assert.equal(plan.total, "534.00"); assert.equal(plan.value, "0.00"); assert.equal(plan.lastValue, null);
  const input = { requestId: "request", saleDate: "2026-11-16", representativeId: "a", witnessId: "b", installmentCount: 3, firstInstallmentDate: "2026-12-10", paymentMethod: "PAYROLL_DEDUCTION", units: [{ requestItemId: "item", equipmentUnitId: "unit", totalValue: "100,00" }] };
  assert.equal(orderSaleSchema.safeParse(input).success, true);
  for (const patch of [{ witnessId: "a" }, { representativeId: "" }, { firstInstallmentDate: "" }, { units: [input.units[0], input.units[0]] }, { installmentValue: "1" }]) assert.equal(orderSaleSchema.safeParse({ ...input, ...patch }).success, false);
  assert.equal(orderSaleSchema.safeParse({ ...input, installmentCount: 0, firstInstallmentDate: "" }).success, true);
  assert.throws(() => orderPayment(["0.01"], 2));
});
