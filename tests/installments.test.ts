import { test } from "node:test";
import assert from "node:assert/strict";
import { installmentPlan, normalizePayment, updatePayment, moneyCents, installmentDescription } from "../src/lib/installments";
import { paymentSchema } from "../src/lib/sale-validation";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SalePaymentFields } from "../src/components/sale-payment-fields";

const parcelled = { totalValue: "600.00", installmentBalance: "600.00", installmentCount: 3, installmentValue: "200.00", firstInstallmentDate: "2026-11-05", paymentMethod: "PAYROLL_DEDUCTION" as const };
test("saldo zero limpa estado e payload, sem alterar a forma de pagamento", () => {
  for (const zero of ["0", "0.00", "0,00"]) {
    const payment = updatePayment(parcelled, "installmentBalance", zero);
    assert.equal(payment.installmentCount, 0); assert.equal(payment.installmentValue, "0.00"); assert.equal(payment.firstInstallmentDate, "");
    assert.equal(payment.paymentMethod, "PAYROLL_DEDUCTION"); assert.ok(paymentSchema.safeParse(payment).success);
    assert.deepEqual(normalizePayment({ ...parcelled, installmentBalance: zero }), payment);
  }
  // Payload que contorna o formulário permanece sujeito à validação no servidor.
  assert.equal(paymentSchema.safeParse({ ...parcelled, installmentBalance: "0" }).success, false);
});
test("saldo positivo reabilita parcelas e exige quantidade, valor e data", () => {
  const zero = normalizePayment({ ...parcelled, installmentBalance: "0" });
  const next = updatePayment(zero, "installmentBalance", "600,00");
  assert.equal(next.installmentCount, 1); assert.equal(next.installmentValue, "600.00"); assert.equal(next.firstInstallmentDate, "");
  for (const patch of [{ installmentCount: 0 }, { installmentValue: "0" }, { firstInstallmentDate: "" }]) assert.equal(paymentSchema.safeParse({ ...parcelled, ...patch }).success, false);
});
test("cálculo automático e ajuste residual fecham o saldo sem ponto flutuante", () => {
  assert.deepEqual(installmentPlan("600", 3), { value: "200.00", lastValue: "200.00", residualCents: 0 });
  assert.deepEqual(installmentPlan("100,00", 3), { value: "33.33", lastValue: "33.34", residualCents: 1 });
  assert.deepEqual(installmentPlan("100", 3, "33.34"), { value: "33.34", lastValue: "33.32", residualCents: -2 });
  assert.equal(installmentPlan("100", 3, "33.00"), null);
  assert.equal(installmentPlan("0.01", 3), null);
  for (let cents = 100; cents <= 200; cents++) for (let count = 1; count <= 9; count++) {
    const balance = (cents / 100).toFixed(2); const plan = installmentPlan(balance, count)!;
    assert.equal(moneyCents(plan.value)! * BigInt(count - 1) + moneyCents(plan.lastValue)!, BigInt(cents));
  }
  assert.equal(updatePayment(parcelled, "installmentBalance", "100").installmentValue, "33.33");
  assert.equal(updatePayment(parcelled, "installmentCount", 2).installmentValue, "300.00");
  assert.ok(paymentSchema.safeParse({ ...parcelled, totalValue: "100", installmentBalance: "100", installmentValue: "33.33" }).success);
  assert.match(installmentDescription(3, "33.33", "33.34"), /última.*33,34/);
});
test("pagamento integral em PIX/Outro e parcelado em folha são aceitos", () => {
  for (const method of ["PIX", "OTHER"]) assert.ok(paymentSchema.safeParse({ totalValue: "180", installmentBalance: "0", installmentCount: 0, installmentValue: "0", firstInstallmentDate: "", paymentMethod: method }).success);
  assert.ok(paymentSchema.safeParse(parcelled).success);
});
test("formulário desabilita os três campos sem saldo e exige dados no parcelamento", () => {
  const html = (payment: typeof parcelled) => renderToStaticMarkup(createElement(SalePaymentFields, { payment, manual: false, onChange: () => {}, onManualChange: () => {} }));
  const zero = html(normalizePayment({ ...parcelled, installmentBalance: "0" }));
  assert.ok(zero.includes("Não há saldo parcelado nesta venda."));
  for (const name of ["installmentCount", "installmentValue", "firstInstallmentDate"]) {
    const tag = new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(zero)?.[0] ?? "";
    assert.match(tag, /disabled=""/); assert.doesNotMatch(tag, /required=""/);
  }
  const positive = html(parcelled);
  for (const name of ["installmentCount", "installmentValue", "firstInstallmentDate"]) {
    const tag = new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(positive)?.[0] ?? "";
    assert.doesNotMatch(tag, /disabled=""/); assert.match(tag, /required=""/);
  }
  assert.ok(positive.includes("200,00"));
});
