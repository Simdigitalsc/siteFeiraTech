import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { verifyPassword } from "../../src/lib/password";

export async function checkAdminAccountHttp(db: PrismaClient, base: string, adminId: string, cookie: string, collaboratorCookie: string) {
  const initial = "Inicio8!", changed = "Trocar8!", reset = "Resetar!";
  const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  async function post(path: string, selector: string, values: Record<string, string>, readCookie = cookie, postCookie = readCookie) {
    const page = await fetch(base + path, { headers: { Cookie: readCookie }, redirect: "manual" }); assert.equal(page.status, 200, path);
    const html = await page.text();
    const formHtml = (html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g) ?? []).find(f => f.includes(`name="${selector}"`)); assert.ok(formHtml, selector);
    const form = new FormData();
    for (const input of formHtml.match(/<input\b[^>]*>/g) ?? []) {
      const name = input.match(/\bname="([^"]*)"/)?.[1]; if (name) form.set(decode(name), decode(input.match(/\bvalue="([^"]*)"/)?.[1] ?? ""));
    }
    Object.entries(values).forEach(([key, value]) => form.set(key, value));
    return fetch(base + path, { method: "POST", body: form, headers: { Cookie: postCookie, Origin: base }, redirect: "manual" });
  }
  const login = (email: string, password: string) => post("/admin/login", "email", { email, password }, "");
  function session(response: Response) {
    assert.equal(response.status, 303); const header = response.headers.getSetCookie().find(c => c.startsWith("ft_admin=")); assert.ok(header?.includes("HttpOnly")); return header!.split(";")[0];
  }
  const createInput = { name: "Administrador HTTP", email: " NOVO-HTTP@EXAMPLE.TEST ", active: "on", password: initial, confirmPassword: initial };
  for (const deniedCookie of ["", collaboratorCookie]) {
    const denied = await post("/admin/administradores/novo", "email", createInput, cookie, deniedCookie);
    assert.ok([303, 307].includes(denied.status)); assert.equal(new URL(denied.headers.get("location")!, base).pathname, "/admin/login");
  }
  assert.equal(await db.admin.count({ where: { email: "novo-http@example.test" } }), 0);
  const created = await post("/admin/administradores/novo", "email", createInput); assert.equal(created.status, 303);
  const target = await db.admin.findUniqueOrThrow({ where: { email: "novo-http@example.test" } });
  assert.ok(await verifyPassword(initial, target.passwordHash));
  const paths = ["/admin/administradores", "/admin/administradores/novo", `/admin/administradores/${target.id}`, `/admin/administradores/${target.id}/editar`, `/admin/administradores/${target.id}/senha`, "/admin/perfil", "/admin/perfil/senha"];
  for (const path of paths) {
    const response = await fetch(base + path, { headers: { Cookie: cookie }, redirect: "manual" }); assert.equal(response.status, 200, path);
    const html = await response.text();
    if (path.endsWith("/novo") || path.endsWith("/senha")) {
      for (const name of ["password", "confirmPassword"]) {
        const field = (html.match(/<input\b[^>]*>/g) ?? []).find(tag => tag.includes(`name="${name}"`));
        assert.ok(field && /minLength="8"/i.test(field) && /maxLength="128"/i.test(field), `${path}: limites HTML de ${name}`);
      }
      assert.ok(html.includes("Use uma senha exclusiva de 8 a 128 caracteres."));
    }
    for (const secret of ["passwordHash", "credentialVersion", "scrypt-v1$", initial]) assert.ok(!html.includes(secret), `${path} não pode expor ${secret}`);
    for (const c of ["", collaboratorCookie]) assert.equal((await fetch(base + path, { headers: { Cookie: c }, redirect: "manual" })).status, 307);
  }
  const duplicate = await post("/admin/administradores/novo", "email", createInput); assert.equal(duplicate.status, 200); assert.ok((await duplicate.text()).includes("e-mail já está em uso"));
  const originalAdmin = await db.admin.findUniqueOrThrow({ where: { id: adminId } });
  const profile = await post("/admin/perfil", "name", { name: "Perfil HTTP Atualizado", email: "forjado@example.test", active: "false" }); assert.equal(profile.status, 200);
  assert.equal((await db.admin.findUniqueOrThrow({ where: { id: adminId } })).email, originalAdmin.email);
  let targetCookie = session(await login(target.email, initial));
  const wrong = await post("/admin/perfil/senha", "currentPassword", { currentPassword: "senha-incorreta", password: changed, confirmPassword: changed }, targetCookie);
  assert.equal(wrong.status, 200); assert.ok((await wrong.text()).includes("Senha atual incorreta"));
  const ownChanged = await post("/admin/perfil/senha", "currentPassword", { currentPassword: initial, password: changed, confirmPassword: changed }, targetCookie);
  assert.equal(ownChanged.status, 303); assert.ok(ownChanged.headers.get("location")?.includes("passwordChanged=1"));
  assert.equal((await fetch(base + "/admin/perfil", { headers: { Cookie: targetCookie }, redirect: "manual" })).status, 307);
  assert.equal(await db.session.count({ where: { adminId: target.id } }), 0);
  assert.equal((await login(target.email, initial)).status, 200);
  targetCookie = session(await login(target.email, changed));
  const resetResponse = await post(`/admin/administradores/${target.id}/senha`, "password", { password: reset, confirmPassword: reset }); assert.equal(resetResponse.status, 303);
  assert.equal((await fetch(base + "/admin", { headers: { Cookie: targetCookie }, redirect: "manual" })).status, 307);
  assert.equal(await db.session.count({ where: { adminId: target.id } }), 0);
  targetCookie = session(await login(target.email, reset));
  const inactive = await post(`/admin/administradores/${target.id}/editar`, "email", { name: target.name, email: target.email, active: "" }); assert.equal(inactive.status, 303);
  assert.equal((await fetch(base + "/admin", { headers: { Cookie: targetCookie }, redirect: "manual" })).status, 307);
  assert.equal((await login(target.email, reset)).status, 200);
  const selfOff = await post(`/admin/administradores/${adminId}/editar`, "email", { name: "Perfil HTTP Atualizado", email: originalAdmin.email, active: "" }); assert.equal(selfOff.status, 200);
  assert.equal((await db.admin.findUniqueOrThrow({ where: { id: adminId } })).active, true);
  const events = await db.adminAuditEvent.findMany({ where: { targetAdminId: target.id } });
  for (const action of ["CREATE", "CHANGE_PASSWORD", "RESET_PASSWORD", "DEACTIVATE"]) assert.ok(events.some(e => e.action === action));
  for (const password of [initial, changed, reset]) assert.ok(!JSON.stringify(events).includes(password));
  console.info("Administradores: sete rotas protegidas, Server Actions, perfil, senhas, revogação e auditoria verificados por HTTP.");
}
