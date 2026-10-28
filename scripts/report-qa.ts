import { mkdir,writeFile } from "node:fs/promises";
import { createCanvas,DOMMatrix,ImageData,Path2D } from "@napi-rs/canvas";
import { financePdf } from "../src/lib/finance-export";
import { financeFixture } from "../tests/fixtures/finance-data";
async function main(){
  Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});const{getDocument}=await import("pdfjs-dist/legacy/build/pdf.mjs");
  const directory="tmp/pdfs/relatorio-qa";await mkdir(directory,{recursive:true});const bytes=await financePdf(financeFixture());await writeFile(`${directory}/relatorio-qa.pdf`,bytes);
  const task=getDocument({data:new Uint8Array(bytes)}),pdf=await task.promise;
  for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),viewport=page.getViewport({scale:1.6}),canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));await page.render({canvas:canvas as unknown as HTMLCanvasElement,canvasContext:canvas.getContext("2d") as unknown as CanvasRenderingContext2D,viewport}).promise;await writeFile(`${directory}/page-${i}.png`,canvas.toBuffer("image/png"));}
  console.info(`${pdf.numPages} páginas do relatório executivo fictício renderizadas em ${directory}.`);await task.destroy();
}
void main();
