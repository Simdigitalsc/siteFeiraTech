import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../src/lib/password";
import { equipmentIdentifiersSchema, isValidCpf, registrationSchema, safeReturnTo } from "../src/lib/validation";
import { formatEquipmentIdentifier } from "../src/lib/equipment";

test("unidade exige pelo menos série ou patrimônio e normaliza identificadores vazios", () => {
  for (const input of [{}, { serialNumber: null, assetNumber: null }, { serialNumber: "  ", assetNumber: "\t\n" }]) {
    assert.equal(equipmentIdentifiersSchema.safeParse(input).success, false);
  }
  assert.deepEqual(equipmentIdentifiersSchema.parse({ serialNumber: " SERIAL-1 ", assetNumber: " " }), { serialNumber: "SERIAL-1", assetNumber: null });
  assert.deepEqual(equipmentIdentifiersSchema.parse({ assetNumber: " ATIVO-1 " }), { serialNumber: null, assetNumber: "ATIVO-1" });
  assert.equal(equipmentIdentifiersSchema.safeParse({ serialNumber: "S1", assetNumber: "A1" }).success, true);
  assert.equal(formatEquipmentIdentifier({ serialNumber: "S1", assetNumber: null }), "Série S1");
  assert.equal(formatEquipmentIdentifier({ serialNumber: null, assetNumber: "A1" }), "Patrimônio A1");
});

test("scrypt gera salts distintos, verifica senha e rejeita senha errada/hash inválido", async () => {
  const password = "Senha-de-teste-2026!";
  const [a, b] = await Promise.all([hashPassword(password), hashPassword(password)]);
  assert.notEqual(a, b);
  assert.ok(!a.includes(password));
  assert.equal(await verifyPassword(password, a), true);
  assert.equal(await verifyPassword("senha-incorreta", a), false);
  assert.equal(await verifyPassword(password, "scrypt-v1$bad$hash"), false);
});
test("CPF rejeita dígitos repetidos, formato incorreto e verificadores inválidos", () => {
  assert.equal(isValidCpf("00000000191"), true);
  for (const value of ["11111111111", "00000000000", "00000000192", "123", "000.000.001-91"]) assert.equal(isValidCpf(value), false);
});
test("cadastro normaliza dados e recusa senha curta e CPF inválido", () => {
  const input = { fullName: "Pessoa Fictícia", cpf: "000.000.001-91", email: " PESSOA@EXAMPLE.TEST ", department: "TI", phone: "(00) 00000-0000", password: "Senha-de-teste-2026!", confirmPassword: "Senha-de-teste-2026!" };
  const result = registrationSchema.parse(input);
  assert.equal(result.email, "pessoa@example.test");
  assert.equal(result.cpf, "00000000191");
  assert.equal(result.phone, "00000000000");
  assert.equal(registrationSchema.safeParse({ ...input, password: "123456" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...input, cpf: "11111111111" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...input, cpf: "abc00000000191" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...input, cpf: "000.00000191" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...input, confirmPassword: "diferente" }).success, false);
});
test("redirect de autenticação permite apenas caminhos públicos esperados", () => {
  for (const value of ["https://evil.test", "//evil.test", "/admin", "/\\evil.test", "/%2f%2fevil.test", null]) assert.equal(safeReturnTo(value), "/carrinho");
  assert.equal(safeReturnTo("/equipamentos/demo-monitor-dell"), "/equipamentos/demo-monitor-dell");
});
