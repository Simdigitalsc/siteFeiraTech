import { test } from "node:test";
import assert from "node:assert/strict";
import { accountCreateSchema, accountResetSchema, ownPasswordSchema } from "../src/lib/admin-account-validation";
import { passwordSchema } from "../src/lib/validation";

test("política de administradores aceita 8 a 128 caracteres nos três fluxos", () => {
  const schemas = [
    { schema: accountCreateSchema, extra: { name: "Administrador Teste", email: "admin@example.test", active: true } },
    { schema: accountResetSchema, extra: { version: "2026-10-29T12:00:00.000Z" } },
    { schema: ownPasswordSchema, extra: { currentPassword: "senha-atual" } },
  ];
  for (const { schema, extra } of schemas) {
    for (const length of [7, 8, 128, 129]) {
      const password = "a".repeat(length);
      assert.equal(schema.safeParse({ ...extra, password, confirmPassword: password }).success, length >= 8 && length <= 128, `${length} caracteres`);
    }
    assert.equal(schema.safeParse({ ...extra, password: "Senha888", confirmPassword: "Outra888" }).success, false);
    assert.equal(schema.safeParse({ ...extra, password: "Senha888", confirmPassword: "curta" }).success, false);
  }
});
test("a política dos colaboradores mantém o mínimo anterior", () => {
  assert.equal(passwordSchema.safeParse("Inicio8!").success, false);
  assert.equal(passwordSchema.safeParse("a".repeat(12)).success, true);
});
