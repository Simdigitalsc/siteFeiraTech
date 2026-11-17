import { spawn } from "node:child_process";
import assert from "node:assert/strict";

// Requer npm run build. Não usa banco nem credenciais; verifica fronteiras públicas.
const port = 3100;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { stdio: ["ignore", "pipe", "pipe"] });
let output = "";
server.stdout.on("data", (chunk) => { output += chunk.toString(); });
server.stderr.on("data", (chunk) => { output += chunk.toString(); });
try {
  await new Promise((resolve, reject) => {
    const deadline = setTimeout(() => { clearInterval(poll); reject(new Error("Servidor não iniciou em 20 segundos.")); }, 20000);
    const poll = setInterval(() => {
      if (output.includes("Ready")) { clearTimeout(deadline); clearInterval(poll); resolve(); }
    }, 100);
    server.once("exit", (code) => { clearTimeout(deadline); clearInterval(poll); reject(new Error(`Servidor encerrou: ${code}`)); });
  });
  const base = `http://127.0.0.1:${port}`;
  for (const path of ["/", "/entrar", "/cadastro", "/admin/login"]) {
    const response = await fetch(`${base}${path}`, { redirect: "manual" });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    const html = await response.text();
    assert.ok(html.includes('lang="pt-BR"'), path);
    assert.ok(html.includes('data-scroll-behavior="smooth"'), "O html declara o smooth scroll para o Next.js");
    if (path === "/") assert.ok(html.includes("nova oportunidade."));
    console.info(`OK público ${path} → 200`);
  }
  for (const path of ["/admin", "/admin/produtos", "/admin/colaboradores", "/admin/pessoas-autorizadas", "/admin/vendas", "/admin/configuracoes", "/admin/colaboradores/qualquer-id", "/admin/solicitacoes", "/admin/dashboard-vendas", "/admin/relatorios", "/admin/relatorios/exportar?format=pdf", "/admin/solicitacoes/qualquer-id/converter", "/admin/vendas/conferencia-pedido/qualquer-id", "/admin/vendas/qualquer-id/termo"]) {
    const response = await fetch(`${base}${path}`, { redirect: "manual" });
    assert.equal(response.status, 307, path);
    assert.equal(new URL(response.headers.get("location"), base).pathname, "/admin/login");
    console.info(`OK protegido ${path} → login admin`);
  }
  for (const path of ["/admin/administradores", "/admin/administradores/novo", "/admin/administradores/qualquer-id", "/admin/administradores/qualquer-id/editar", "/admin/administradores/qualquer-id/senha", "/admin/perfil", "/admin/perfil/senha"]) {
    const response = await fetch(`${base}${path}`, { redirect: "manual" });
    assert.equal(response.status, 307, path);
    assert.equal(new URL(response.headers.get("location"), base).pathname, "/admin/login");
    console.info(`OK administradores protegido ${path}`);
  }
  const cart = await fetch(`${base}/carrinho`, { redirect: "manual" });
  assert.equal((await fetch(`${base}/documentos/documento-inexistente`, { redirect: "manual" })).status, 404);
  assert.equal(cart.status, 307);
  const login = new URL(cart.headers.get("location"), base);
  assert.equal(login.pathname, "/entrar");
  assert.equal(login.searchParams.get("next"), "/carrinho");
  console.info("OK carrinho → login colaborador com retorno ao carrinho");
  for (const path of ["/carrinho/conferir", "/minha-conta", "/minha-conta/solicitacoes/qualquer-id"]) {
    const response = await fetch(`${base}${path}`, { redirect: "manual" });
    assert.equal(response.status, 307, path);
    const destination = new URL(response.headers.get("location"), base);
    assert.equal(destination.pathname, "/entrar"); assert.equal(destination.searchParams.get("next"), path);
    console.info(`OK colaborador protegido ${path} → login com retorno`);
  }
} finally {
  server.kill();
}
