import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import { PurchaseTermRenderer } from "../src/lib/term-pdf";
import { termFixture } from "./fixtures/term-data";
import { Prisma } from "@prisma/client";

test("PDF A4 conserva cláusulas originais, campos brasileiros, paginação e textos extensos", async () => {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const renderer = new PurchaseTermRenderer();
  const snapshot = termFixture(await renderer.fingerprint());
  const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
  const source: string[] = JSON.parse(await readFile("assets/term/source-paragraphs.json", "utf8"));
  const info = JSON.parse(await readFile("assets/term/source-info.json", "utf8"));
  assert.ok(JSON.stringify(info).includes(createHash("sha256").update(await readFile("docs/termo de compra de equipamento.docx")).digest("hex")));
  for (const scenario of ["normal", "extended", "residual"]) {
    const marker = "FINAL-DAS-CONDIÇÕES-EXTENSAS";
    const data = scenario === "extended" ? { ...snapshot, equipmentOperatingCondition: "Condição verificada. ".repeat(300) + marker } : scenario === "residual" ? { ...snapshot, totalValue: new Prisma.Decimal("100"), installmentBalance: new Prisma.Decimal("100"), installmentCount: 3, installmentValue: new Prisma.Decimal("33.33"), lastInstallmentValue: new Prisma.Decimal("33.34") } : snapshot;
    const bytes = await renderer.render(data, 123); assert.equal(bytes.subarray(0,5).toString(), "%PDF-");
    const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }); const pdf = await task.promise;
    try {
      assert.ok(pdf.numPages >= 3); let text = "";
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i); const viewport = page.getViewport({ scale: 1 });
        assert.ok(Math.abs(viewport.width - 595.28) < 1); assert.ok(Math.abs(viewport.height - 841.89) < 1);
        const content = await page.getTextContent();
        text += content.items.map((item) => "str" in item ? item.str : "").join(" ") + " ";
      }
      text = normalize(text);
      for (const clause of source.filter((line) => line.length > 130 && !line.includes("____"))) assert.ok(text.includes(normalize(clause)), `Cláusula preservada: ${clause.slice(0,70)}`);
      for (const value of ["000.000.001-91", "05/11/2026", "27 de outubro de 2026", "TESTE-1001", "TESTEMUNHA FICTÍCIA", "Assinatura:", "FTV-000123", ...(scenario === "residual" ? ["100,00", "33,33", "33,34", "última parcela"] : ["120,50", "60,25"])]) assert.ok(text.includes(value), value);
      assert.equal((text.match(/Assinatura:/g) ?? []).length, 3);
      assert.ok(!/TESTEMUNHA [12]/.test(text));
      if (scenario === "extended") assert.ok(text.includes(marker));
    } finally { await task.destroy(); }
  }
  await assert.rejects(renderer.render({ ...snapshot, termTemplateHash: "0".repeat(64) }, 123), /modelo/);
});

test("nova via identifica versão e data, com responsáveis e pagamento corrigidos", async () => {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const renderer = new PurchaseTermRenderer(), fixture = termFixture(await renderer.fingerprint());
  const snapshot = { ...fixture, representativeName: "REPRESENTANTE CORRIGIDO", witnessName: "TESTEMUNHA CORRIGIDA", totalValue: new Prisma.Decimal("120"), installmentBalance: new Prisma.Decimal("120"), installmentCount: 3, installmentValue: new Prisma.Decimal("40"), lastInstallmentValue: new Prisma.Decimal("40"), firstInstallmentDate: new Date("2027-01-31T00:00:00Z") };
  const bytes = await renderer.render(snapshot, 1, undefined, { version: 2, issuedAt: new Date("2026-11-17T12:00:00Z") });
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }), pdf = await task.promise;
  try {
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) { const content = await (await pdf.getPage(i)).getTextContent(); const pageText = content.items.map(item => "str" in item ? item.str : "").join(" "); assert.ok(pageText.includes("Versão 2")); text += pageText + " "; }
    for (const label of ["17/11/2026", "REPRESENTANTE CORRIGIDO", "TESTEMUNHA CORRIGIDA", "120,00", "40,00", "31/01/2027", "FTV-000001"]) assert.ok(text.includes(label), label);
    assert.equal((text.match(/Assinatura:/g) ?? []).length, 3);
  } finally { await task.destroy(); }
});

test("um único termo lista todos os equipamentos, total global, parcelas e três assinaturas", async () => {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const renderer = new PurchaseTermRenderer(), fixture = termFixture(await renderer.fingerprint());
  const items = ["70", "64", "400"].map((value, index) => ({ ...fixture, equipmentName: `EQUIPAMENTO-DO-PEDIDO-${index + 1}`, equipmentAssetNumber: `PATRIMONIO-PEDIDO-${index + 1}`, equipmentSerial: null, totalValue: new Prisma.Decimal(value), equipmentDefects: `Defeito individual ${index + 1}` }));
  const header = { ...fixture, totalValue: new Prisma.Decimal("534"), installmentBalance: new Prisma.Decimal("534"), installmentCount: 3, installmentValue: new Prisma.Decimal("178"), lastInstallmentValue: new Prisma.Decimal("178") };
  const bytes = await renderer.render(header, 456, items), task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }), pdf = await task.promise;
  try {
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i), content = await page.getTextContent();
      const pageText = content.items.map(item => "str" in item ? item.str : "").join(" ");
      assert.ok(pageText.includes(`Página ${i} de ${pdf.numPages}`));
      text += pageText + " ";
    }
    text = text.replace(/\s+/g, " ");
    for (let i = 1; i <= 3; i++) for (const label of [`EQUIPAMENTO-DO-PEDIDO-${i}`, `PATRIMONIO-PEDIDO-${i}`, `Defeito individual ${i}`]) assert.ok(text.includes(label), label);
    assert.ok(text.includes("534,00")); assert.ok(text.includes("178,00"));
    assert.equal((text.match(/Assinatura:/g) ?? []).length, 3);
    assert.ok(!/TESTEMUNHA [12]/.test(text));
    const source: string[] = JSON.parse(await readFile("assets/term/source-paragraphs.json", "utf8"));
    for (const clause of source.filter(line => line.length > 130 && !line.includes("____"))) assert.ok(text.includes(clause.replace(/\s+/g, " ").trim()), clause.slice(0,60));
  } finally { await task.destroy(); }
});
