import PDFDocument from "pdfkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FinanceReport } from "./finance";
import { financialLabels } from "./finance";
import { paymentLabels, formatDate } from "./sale-utils";
import palette from "../theme/palette.json";

export const reportCategories: Record<string,string> = { MONITOR: "Monitor", DESKTOP: "Desktop", CELLPHONE: "Celular" };
export const reportMoney = (value: string) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
export const periodLabel = (report: FinanceReport) => !report.filters.start && !report.filters.end ? "Toda a feira" : `${report.filters.start ? formatDate(report.filters.start) : "Início da feira"} a ${report.filters.end ? formatDate(report.filters.end) : "sem limite final"}`;
export function reportFilterText(report: FinanceReport) {
  return [periodLabel(report), report.filters.category ? reportCategories[report.filters.category] : "Todas as categorias", report.filters.product ? `Produto: ${report.rows.find((r) => r.productId === report.filters.product)?.product ?? report.filters.product}` : "Todos os produtos", report.filters.method ? paymentLabels[report.filters.method] : "Todas as formas", report.filters.financial ? financialLabels[report.filters.financial] : "Todas as situações"].join(" · ");
}
export function financeCsv(report: FinanceReport) {
  const cell = (raw: string) => { let value = raw.replace(/\0/g, ""); if (/^[\s\uFEFF]*[=+\-@]/.test(value)) value = "'" + value; return `"${value.replaceAll('"', '""')}"`; };
  const rows = [["Código FTV", "Data", "Colaborador", "Equipamento", "Categoria", "Patrimônio/Série", "Valor vendido", "Forma de pagamento", "Valor recebido", "Valor pendente", "Situação"], ...report.rows.map((r) => [r.code, formatDate(r.date), r.collaborator, r.product, reportCategories[r.category], [r.asset, r.serial].filter(Boolean).join(" / "), r.value.replace(".", ","), paymentLabels[r.method as keyof typeof paymentLabels], r.received.replace(".", ","), r.pending.replace(".", ","), financialLabels[r.financial]])];
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n") + "\r\n";
}

export async function financePdf(report: FinanceReport) {
  const [regular, bold, header] = await Promise.all(["NotoSans-Regular.ttf", "NotoSans-Bold.ttf", "header.png"].map((file) => readFile(path.join(process.cwd(), "assets/term", file))));
  const doc = new PDFDocument({ size: "A4", layout: "landscape", autoFirstPage: false, bufferPages: true, margins: { top: 90, bottom: 40, left: 40, right: 40 }, info: { Title: "Feira Tech — Relatório Executivo", Author: report.company } });
  doc.registerFont("Body", regular); doc.registerFont("Strong", bold);
  const chunks: Buffer[] = []; const output = new Promise<Buffer>((resolve,reject) => { doc.on("data", (b) => chunks.push(Buffer.from(b))); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  const width = 761.89;
  const headerPage = () => {
    doc.save().rect(40,16,144,40).clip().image(header, -108.8, -2, { width: 436.56 }).restore();
    doc.font("Strong").fontSize(17).fillColor(palette["brand-black"]).text("Feira Tech | Relatório Executivo",210,20,{width:590});
    doc.font("Body").fontSize(9).text(`${report.company} · ${periodLabel(report)}`,210,47,{width:590});
    doc.moveTo(40,74).lineTo(802,74).lineWidth(2).strokeColor(palette["brand-accent-text"]).stroke(); doc.x=40; doc.y=90;
  };
  doc.on("pageAdded", headerPage); doc.addPage();
  const title = (text: string, reserve=65) => { if (doc.y + Math.min(reserve,440) > doc.page.height-42) doc.addPage(); doc.font("Strong").fontSize(13).fillColor(palette["brand-black"]).text(text,40,doc.y,{width}); doc.y+=9; };
  const paragraph = (text: string) => { doc.font("Body").fontSize(9).fillColor(palette["brand-muted"]).text(text,40,doc.y,{width,lineGap:2}); doc.y+=9; };
  const table = (headers: string[], rows: string[][], widths: number[], fontSize=9) => {
    const draw = (cells: string[], heading: boolean) => {
      doc.font(heading ? "Strong" : "Body").fontSize(fontSize);
      const height = Math.max(25, ...cells.map((cell,i) => doc.heightOfString(cell,{width:widths[i]-12})+12));
      if (doc.y + height > doc.page.height-42) { doc.addPage(); if (!heading) draw(headers,true); }
      const top=doc.y; let x=40;
      if (heading) doc.rect(40,top,width,height).fill(palette["brand-black"]);
      cells.forEach((cell,i) => { doc.font(heading?"Strong":"Body").fontSize(fontSize).fillColor(heading?palette["brand-white"]:palette["brand-dark"]).text(cell,x+6,top+6,{width:widths[i]-12,lineGap:1}); x+=widths[i]; });
      doc.moveTo(40,top+height).lineTo(802,top+height).lineWidth(.4).strokeColor(palette["brand-border"]).stroke(); doc.x=40; doc.y=top+height;
    };
    draw(headers,true); for (const row of rows) draw(row,false); doc.y+=16;
  };
  title("Resumo executivo");
  const cards = [["Valor vendido",reportMoney(report.totals.sold)],["Valor recebido",reportMoney(report.totals.received)],["Valor a receber",reportMoney(report.totals.pending)],["Equipamentos vendidos",String(report.totals.equipment)],["Compradores distintos",String(report.totals.buyers)],["Ticket médio por venda",reportMoney(report.totals.average)]];
  const cardsTop=doc.y;
  cards.forEach(([label,value],i) => { const x=40+(i%3)*258, y=cardsTop+Math.floor(i/3)*63; doc.roundedRect(x,y,246,54,6).fill(palette["brand-background"]); doc.font("Body").fontSize(9).fillColor(palette["brand-muted"]).text(label,x+12,y+8,{width:224}); doc.font("Strong").fontSize(17).fillColor(palette["brand-accent-text"]).text(value,x+12,y+25,{width:224}); });
  doc.y=cardsTop+132; paragraph("Ticket médio = valor vendido / número de vendas. Vendas concluídas não significam recebimento confirmado."); paragraph(reportFilterText(report));
  title("Vendas por categoria",60+report.categories.length*25); table(["Categoria","Unidades","Valor vendido"],report.categories.map((v)=>[reportCategories[v.label],String(v.quantity),reportMoney(v.value)]),[341,100,320]);
  title("Formas de pagamento",60+report.methods.length*25); table(["Forma","Vendas","Valor vendido"],report.methods.map((v)=>[paymentLabels[v.label as keyof typeof paymentLabels],String(v.quantity),reportMoney(v.value)]),[341,100,320]);
  title("Recebimento previsto por vencimento",60+report.forecast.length*25); table(["Mês","Parcelas pendentes","Valor a receber"],report.forecast.map(v=>[v.label,String(v.quantity),reportMoney(v.value)]),[341,180,240]);
  title("Recebido por mês de baixa",60+report.receipts.length*25); table(["Mês","Parcelas recebidas","Valor recebido"],report.receipts.map(v=>[v.label,String(v.quantity),reportMoney(v.value)]),[341,180,240]);
  title("Produtos mais vendidos",60+report.ranking.length*35); table(["Equipamento","Unidades","Valor vendido"],report.ranking.map(v=>[v.label,String(v.quantity),reportMoney(v.value)]),[441,100,220]);
  title("Comparação de valor vendido por categoria",40+report.categories.length*27);
  const max = Math.max(1,...report.categories.map(v=>Number(v.value)));
  for (const v of report.categories) { if(doc.y>510)doc.addPage(); const y=doc.y; doc.font("Body").fontSize(9).fillColor(palette["brand-dark"]).text(reportCategories[v.label],40,y,{width:95}); doc.rect(145,y,Math.max(1,Number(v.value)/max*480),12).fill(palette["brand-accent-text"]); doc.text(reportMoney(v.value),640,y,{width:160}); doc.y=y+27; }
  title("Detalhamento das vendas",130);
  if (!report.rows.length) paragraph("Nenhuma venda corresponde aos filtros selecionados.");
  table(["FTV","Data","Colaborador","Equipamento","Categoria","Patrimônio / Série","Vendido","Forma","Recebido","Pendente","Situação"],report.rows.map(r=>[r.code,formatDate(r.date),r.collaborator,r.product,reportCategories[r.category],[r.asset,r.serial].filter(Boolean).join(" / "),reportMoney(r.value),paymentLabels[r.method as keyof typeof paymentLabels],reportMoney(r.received),reportMoney(r.pending),financialLabels[r.financial]]),[62,54,92,108,54,78,61,62,61,61,68],7.5);
  const range=doc.bufferedPageRange();
  for(let i=0;i<range.count;i++){doc.switchToPage(i); const bottom=doc.page.margins.bottom;doc.page.margins.bottom=0;doc.font("Body").fontSize(8).fillColor(palette["brand-muted"]).text(`Uso interno · Gerado em ${new Date(report.generatedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} · Página ${i+1} de ${range.count}`,40,doc.page.height-26,{width,align:"right",lineBreak:false});doc.page.margins.bottom=bottom;}
  doc.end(); return output;
}
