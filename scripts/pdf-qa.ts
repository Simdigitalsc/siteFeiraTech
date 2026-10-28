import { mkdir, writeFile } from "node:fs/promises";
import { createCanvas, DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import { PurchaseTermRenderer } from "../src/lib/term-pdf";
import { termFixture } from "../tests/fixtures/term-data";
import { Prisma } from "@prisma/client";

async function main() {
Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const renderer = new PurchaseTermRenderer();
const snapshot = termFixture(await renderer.fingerprint());
const residual = process.argv.includes("--residual");
if (residual) Object.assign(snapshot, { totalValue: new Prisma.Decimal(100), installmentBalance: new Prisma.Decimal(100), installmentCount: 3, installmentValue: new Prisma.Decimal("33.33"), lastInstallmentValue: new Prisma.Decimal("33.34") });
const bytes = await renderer.render(snapshot, 123);
const directory = residual ? "tmp/pdfs/residual" : "tmp/pdfs";
await mkdir(directory, { recursive: true });
await writeFile(`${directory}/termo-qa-sem-validade.pdf`, bytes);
const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false });
const pdf = await task.promise;
for (let number = 1; number <= pdf.numPages; number++) {
  const page = await pdf.getPage(number); const viewport = page.getViewport({ scale: 1.6 });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: canvas.getContext("2d") as unknown as CanvasRenderingContext2D, viewport }).promise;
  await writeFile(`${directory}/page-${number}.png`, canvas.toBuffer("image/png"));
}
console.info(`${pdf.numPages} páginas A4 geradas e renderizadas em ${directory} (dados fictícios, apenas QA).`);
await task.destroy();
}
void main();
