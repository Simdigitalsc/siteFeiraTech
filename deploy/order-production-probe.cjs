// Sonda de leitura pós-deploy. Cria apenas uma sessão administrativa de cinco
// minutos pelo helper existente e a revoga no finally; nunca cria venda ou pedido.
/* eslint-disable @typescript-eslint/no-require-imports -- CLI CommonJS executado pelo tsx, fora do bundle da aplicação. */
const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { issueAdminSession } = require("../src/lib/auth-credentials.ts");

async function main() {
  const db = new PrismaClient(), token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  try {
    const admin = await db.admin.findFirstOrThrow({ where: { active: true }, select: { id: true, credentialVersion: true }, orderBy: { createdAt: "asc" } });
    await issueAdminSession(db, { ownerId: admin.id, credentialVersion: admin.credentialVersion, tokenHash, expiresAt: new Date(Date.now() + 300000) });
    const headers = { Host: "45.235.54.130:3001", Cookie: `ft_admin=${token}` };
    async function page(route) {
      const response = await fetch(`http://app:3000${route}`, { headers, redirect: "manual" });
      assert.equal(response.status, 200, route);
      const html = await response.text();
      assert.ok(!html.includes("Não foi possível carregar esta página"), route);
      assert.ok(!html.includes("passwordHash"), route);
      return html;
    }
    for (const route of ["/admin", "/admin/produtos", "/admin/solicitacoes", "/admin/vendas", "/admin/configuracoes", "/admin/dashboard-vendas", "/admin/relatorios"]) await page(route);
    const request = await db.purchaseRequest.findFirst({ where: { status: "APPROVED", completedAt: null, items: { some: {}, every: { sales: { none: {} } } } }, select: { id: true } });
    if (request) {
      const detail = await page(`/admin/solicitacoes/${request.id}`);
      assert.ok(detail.includes("Converter pedido inteiro em venda"));
      assert.ok(!/converter\/[a-z0-9]+/.test(detail));
      const form = await page(`/admin/solicitacoes/${request.id}/converter`);
      assert.ok(form.includes("Termo e pagamento do pedido inteiro"));
      assert.equal((form.match(/name="installmentCount"/g) || []).length, 1);
      console.info("Pedido aprovado real: botão único e formulário global validados, sem gravar conferência ou venda.");
    } else console.info("Não há pedido aprovado sem vendas; formulário não foi exercitado com dados reais.");
    const completed = await db.sale.findFirst({ where: { status: "COMPLETED", snapshot: { isNot: null } }, select: { id: true } });
    if (completed) {
      const detail = await page(`/admin/vendas/${completed.id}`);
      assert.ok(detail.includes("Revisar termo e gerar nova vers\u00e3o"));
      const form = (await page(`/admin/vendas/${completed.id}/termo`)).replace(/<!--[\s\S]*?-->/g, "");
      for (const name of ["representativeId", "witnessId", "reason", "acknowledged"]) assert.ok(form.includes(`name="${name}"`), name);
      assert.match(form, /<input[^>]*name="totalValue"[^>]*readOnly|<input[^>]*readOnly[^>]*name="totalValue"/i);
      console.info("Revisao: formulario autenticado, responsaveis, motivo e total protegido; sem emitir termo real.");
    }
    const document = await db.saleDocument.findFirst({ where: { type: "PURCHASE_TERM" }, select: { id: true, sizeBytes: true, sha256: true, saleId: true } });
    if (document) {
      await page(`/admin/vendas/${document.saleId}`);
      const response = await fetch(`http://app:3000/documentos/${document.id}`, { headers });
      assert.equal(response.status, 200);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.subarray(0,5).toString(), "%PDF-");
      assert.equal(bytes.length, document.sizeBytes);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), document.sha256);
      assert.equal((await fetch(`http://app:3000/documentos/${document.id}`, { headers: { Host: headers.Host } })).status, 404);
      console.info("PDF histórico: leitura administrativa, tamanho, SHA-256 e bloqueio anônimo validados.");
    } else console.info("Nenhum termo histórico disponível para a sonda de leitura.");
    console.info("Sete páginas administrativas autenticadas passaram; nenhuma senha foi consultada ou alterada.");
  } finally {
    try { await db.session.deleteMany({ where: { tokenHash, role: "ADMIN" } }); console.info("Sessão temporária revogada."); }
    finally { await db.$disconnect(); }
  }
}
main().catch(() => { console.error("Sonda falhou; consultar as verificações de produção antes de prosseguir."); process.exitCode = 1; });
