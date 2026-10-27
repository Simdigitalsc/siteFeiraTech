import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import { PurchaseTermRenderer } from "../src/lib/term-pdf";
import { termFixture } from "./fixtures/term-data";

test("PDF A4 conserva cláusulas originais, campos brasileiros, paginação e textos extensos", async () => {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const renderer = new PurchaseTermRenderer();
  const snapshot = termFixture(await renderer.fingerprint());
  const normalize = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
  const source: string[] = JSON.parse(await readFile("assets/term/source-paragraphs.json", "utf8"));
  const info = JSON.parse(await readFile("assets/term/source-info.json", "utf8"));
  assert.ok(JSON.stringify(info).includes(createHash("sha256").update(await readFile("docs/termo de compra de equipamento.docx")).digest("hex")));
  for (const extended of [false, true]) {
    const marker = "FINAL-DAS-CONDIÇÕES-EXTENSAS";
    const data = extended ? { ...snapshot, equipmentOperatingCondition: "Condição verificada. ".repeat(300) + marker } : snapshot;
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
      for (const value of ["000.000.001-91", "120,50", "60,25", "05/11/2026", "27 de outubro de 2026", "TESTE-1001", "TESTEMUNHA FICTÍCIA DOIS", "Assinatura:", "FTV-000123"]) assert.ok(text.includes(value), value);
      if (extended) assert.ok(text.includes(marker));
    } finally { await task.destroy(); }
  }
  await assert.rejects(renderer.render({ ...snapshot, termTemplateHash: "0".repeat(64) }, 123), /modelo/);
});
