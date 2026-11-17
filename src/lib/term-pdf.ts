import PDFDocument from "pdfkit";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import type { SaleSnapshot } from "@prisma/client";
import { formatCpf, formatDate, paymentLabels, saleCode } from "./sale-validation";

export type TermSnapshot = Omit<SaleSnapshot, "id" | "saleId" | "createdAt">;
export interface TermRenderer {
  fingerprint(): Promise<string>;
  render(snapshot: TermSnapshot, number: number, items?: TermSnapshot[], edition?: { version: number; issuedAt: Date }): Promise<Buffer>;
}

export class PurchaseTermRenderer implements TermRenderer {
  constructor(private readonly assetsDirectory = path.join(process.cwd(), "assets/term")) {}
  private async assets() {
    // Os assets versionados são incluídos explicitamente em next.config.ts e no Dockerfile.
    const [source, header, regular, bold, info] = await Promise.all(["source-paragraphs.json", "header.png", "NotoSans-Regular.ttf", "NotoSans-Bold.ttf", "source-info.json"].map((file) => readFile(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ this.assetsDirectory, file))));
    const paragraphs: string[] = JSON.parse(source.toString("utf8"));
    const required = ["1. IDENTIFICAÇÃO DAS PARTES", "2. IDENTIFICAÇÃO DO EQUIPAMENTO", "3. CARÁTER VOLUNTÁRIO DA AQUISIÇÃO", "4. CONDIÇÕES DE PAGAMENTO", "5. DESLIGAMENTO DO(A) COLABORADOR(A)", "6. ENTREGA E TRANSFERÊNCIA DO EQUIPAMENTO", "7. DISPOSIÇÕES GERAIS", "ASSINATURAS"];
    if (!required.every((heading) => paragraphs.includes(heading))) throw new Error("Modelo original do termo inválido ou incompleto.");
    return { paragraphs, header, regular, bold, hash: createHash("sha256").update("purchase-term:v4:audited-revisions").update(source).update(header).update(regular).update(bold).update(info).digest("hex") };
  }
  async fingerprint() { return (await this.assets()).hash; }
  async render(snapshot: TermSnapshot, number: number, items?: TermSnapshot[], edition?: { version: number; issuedAt: Date }) {
    const assets = await this.assets();
    if (snapshot.termTemplateHash !== assets.hash) throw new Error("O modelo do termo mudou. Refaça a conferência antes de confirmar.");
    const doc = new PDFDocument({ size: "A4", autoFirstPage: false, bufferPages: true, margins: { top: 120, bottom: 115, left: 62, right: 62 }, info: { Title: `Termo de compra ${saleCode(number)}`, Author: snapshot.companyName, Subject: "Compra de equipamento usado" } });
    const chunks: Buffer[] = [];
    const result = new Promise<Buffer>((resolve, reject) => { doc.on("data", (chunk) => chunks.push(Buffer.from(chunk))); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
    doc.registerFont("Body", assets.regular); doc.registerFont("Strong", assets.bold);
    doc.on("pageAdded", () => { doc.image(assets.header, 0, 0, { width: doc.page.width, height: doc.page.height }); doc.x = 62; doc.y = 120; });
    doc.addPage();
    const width = doc.page.width - 124;
    const room = (height: number) => { if (doc.y + height > doc.page.height - 115) doc.addPage(); };
    const paragraph = (text: string) => { doc.font("Body").fontSize(10.5).fillColor("#151515").text(text, { width, align: "justify", lineGap: 3, paragraphGap: 8 }); };
    const heading = (text: string) => { room(55); doc.moveDown(.5); doc.font("Strong").fontSize(11).fillColor("#111111").text(text, { width, paragraphGap: 8 }); };
    const field = (label: string, value: string) => { room(35); paragraph(`${label}: ${value || "Não informado"}`); };
    const money = (value: { toString(): string }) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
    const sourceSection = (start: string, next: string) => assets.paragraphs.slice(assets.paragraphs.indexOf(start) + 1, assets.paragraphs.indexOf(next)).filter((line) => line && !line.includes("____"));
    doc.font("Strong").fontSize(12).fillColor("#111111").text(items ? "TERMO INDIVIDUAL DE COMPRA DE EQUIPAMENTOS USADOS E AUTORIZAÇÃO DE DESCONTO EM FOLHA DE PAGAMENTO" : "TERMO INDIVIDUAL DE COMPRA DE EQUIPAMENTO USADO E AUTORIZAÇÃO DE DESCONTO EM FOLHA DE PAGAMENTO", { width, align: "center", lineGap: 3 });
    doc.moveDown(.5); doc.font("Body").fontSize(9).text(saleCode(number), { align: "right" });
    if (edition) doc.text(`Versão ${edition.version} - Emitida em ${edition.issuedAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, { align: "right" });
    heading("1. IDENTIFICAÇÃO DAS PARTES");
    field("EMPRESA", snapshot.companyName); if (snapshot.companyDocument) field("Documento da empresa", snapshot.companyDocument);
    field("COLABORADOR(A)", snapshot.collaboratorName); field("CPF", formatCpf(snapshot.collaboratorCpf));
    heading(items ? "2. IDENTIFICAÇÃO DOS EQUIPAMENTOS" : "2. IDENTIFICAÇÃO DO EQUIPAMENTO");
    for (const [index, equipment] of (items ?? [snapshot]).entries()) {
      if (items) heading(`Equipamento ${index + 1} de ${items.length}`);
      field("Equipamento", equipment.equipmentName); field("Marca/modelo", `${equipment.equipmentBrand} / ${equipment.equipmentModel}`);
      field("Número de série ou patrimônio", [equipment.equipmentSerial ? `Série ${equipment.equipmentSerial}` : "", equipment.equipmentAssetNumber ? `Patrimônio ${equipment.equipmentAssetNumber}` : ""].filter(Boolean).join(" / "));
      field("Acessórios incluídos", equipment.equipmentAccessories); field("Estado de conservação", equipment.equipmentCondition);
      field("Condições de funcionamento e defeitos informados", `${equipment.equipmentOperatingCondition}\nDefeitos informados: ${equipment.equipmentDefects || "Não informados"}`);
      if (items) field("Valor deste equipamento (R$)", money(equipment.totalValue));
    }
    field("Valor total da compra (R$)", money(snapshot.totalValue));
    for (const text of sourceSection("2. IDENTIFICAÇÃO DO EQUIPAMENTO", "3. CARÁTER VOLUNTÁRIO DA AQUISIÇÃO")) paragraph(text);
    heading("3. CARÁTER VOLUNTÁRIO DA AQUISIÇÃO"); for (const text of sourceSection("3. CARÁTER VOLUNTÁRIO DA AQUISIÇÃO", "4. CONDIÇÕES DE PAGAMENTO")) paragraph(text);
    heading("4. CONDIÇÕES DE PAGAMENTO");
    field("Valor total", money(snapshot.totalValue)); field("Saldo a parcelar", money(snapshot.installmentBalance)); field("Quantidade de parcelas", String(snapshot.installmentCount));
    const adjustedLast = snapshot.lastInstallmentValue && !snapshot.lastInstallmentValue.equals(snapshot.installmentValue);
    field(adjustedLast ? `Valor das ${snapshot.installmentCount - 1} primeiras parcelas` : "Valor de cada parcela", money(snapshot.installmentValue));
    if (adjustedLast) field("Valor da última parcela (ajuste de centavos)", money(snapshot.lastInstallmentValue!));
    field("Primeira parcela", snapshot.firstInstallmentDate ? formatDate(snapshot.firstInstallmentDate) : "Não se aplica"); field("Forma de pagamento", paymentLabels[snapshot.paymentMethod]);
    for (const text of sourceSection("4. CONDIÇÕES DE PAGAMENTO", "5. DESLIGAMENTO DO(A) COLABORADOR(A)")) paragraph(text);
    heading("5. DESLIGAMENTO DO(A) COLABORADOR(A)"); for (const text of sourceSection("5. DESLIGAMENTO DO(A) COLABORADOR(A)", "6. ENTREGA E TRANSFERÊNCIA DO EQUIPAMENTO")) paragraph(text);
    heading("6. ENTREGA E TRANSFERÊNCIA DO EQUIPAMENTO"); for (const text of sourceSection("6. ENTREGA E TRANSFERÊNCIA DO EQUIPAMENTO", "7. DISPOSIÇÕES GERAIS")) paragraph(text);
    heading("7. DISPOSIÇÕES GERAIS"); for (const text of sourceSection("7. DISPOSIÇÕES GERAIS", "ASSINATURAS")) paragraph(text);
    room(45); paragraph(`${snapshot.companyCity}/${snapshot.companyState}, ${snapshot.saleDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" })}.`);
    heading("ASSINATURAS");
    for (const [title, name, detail] of [["COLABORADOR(A) / COMPRADOR(A)", snapshot.collaboratorName, ""], ["REPRESENTANTE DA SIM.DIGITAL", snapshot.representativeName, `Cargo: ${snapshot.representativeRole}`], ["TESTEMUNHA", snapshot.witnessName, `CPF: ${formatCpf(snapshot.witnessCpf)}`]]) {
      doc.font("Body").fontSize(10);
      const blockHeight = [title, `Nome: ${name}`, detail, "Assinatura: __________________________________________________"].filter(Boolean).reduce((sum, text) => sum + doc.heightOfString(text, { width }), 38);
      room(blockHeight); doc.moveDown(.6); doc.font("Strong").fontSize(10).text(title, { width, paragraphGap: 5 });
      doc.font("Body").fontSize(10).text(`Nome: ${name}`, { width, paragraphGap: 5 }); if (detail) doc.text(detail, { width, paragraphGap: 5 }); doc.moveDown(.6); doc.text("Assinatura: __________________________________________________", { width });
    }
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i); const bottom = doc.page.margins.bottom; doc.page.margins.bottom = 0;
      doc.font("Body").fontSize(8).fillColor("#555555").text(`${saleCode(number)}${edition ? ` - Versão ${edition.version}` : ""} - Página ${i + 1} de ${range.count}`, 62, doc.page.height - 100, { width, height: 12, align: "right", lineBreak: false });
      doc.page.margins.bottom = bottom;
    }
    doc.end(); return result;
  }
}
