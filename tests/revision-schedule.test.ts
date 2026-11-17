import { test } from "node:test";
import assert from "node:assert/strict";
import { monthlyDate, revisionSchedule } from "../src/lib/revision-schedule";
import { moneyCents } from "../src/lib/installments";
test("cronograma revisado fecha entrada, parcelas residuais e totais individuais",()=>{
  const plan=revisionSchedule({totalValue:"100",installmentBalance:"80",installmentCount:3,installmentValue:"26.66",firstInstallmentDate:"2027-01-31",paymentMethod:"BOLETO"},"2026-11-12",["30","70"]);
  assert.deepEqual(plan.global.map(row=>row.amount),["20.00","26.66","26.66","26.68"]);
  assert.deepEqual(plan.global.map(row=>row.dueDate),["2026-11-12","2027-01-31","2027-02-28","2027-03-31"]);
  plan.global.forEach((row,index)=>assert.equal(plan.units.reduce((sum,unit)=>sum+moneyCents(unit[index].amount)!,BigInt(0)),moneyCents(row.amount)));
  assert.equal(plan.units[0].reduce((sum,row)=>sum+moneyCents(row.amount)!,BigInt(0)),BigInt(3000));
  assert.equal(monthlyDate("2028-01-31",1),"2028-02-29");
});
