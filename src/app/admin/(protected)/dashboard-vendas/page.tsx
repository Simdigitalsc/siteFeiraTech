import Link from "next/link";
import { financeService } from "@/lib/finance-runtime";
import { FinanceFilterForm, ExecutiveIndicators, FinanceCharts, ExportLinks } from "@/components/finance-report";
export default async function SalesDashboard({ searchParams }: {searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  let report; const input=await searchParams;
  try {report=await financeService.report(input);}catch{return <><h1>Dashboard de Vendas</h1><p className="notice notice-error">Não foi possível consultar os indicadores. Confira os filtros, o período e a disponibilidade do banco.</p><Link className="button" href="/admin/dashboard-vendas">Limpar filtros</Link></>;}
  const products=await financeService.products();
  return <><div className="section-heading"><div><h1>Dashboard de Vendas</h1><p>Resultados executivos e acompanhamento financeiro da Feira Tech.</p></div><Link className="button button-soft" href="/admin/relatorios">Relatórios</Link></div><FinanceFilterForm filters={report.filters} products={products} base="/admin/dashboard-vendas"/><ExecutiveIndicators report={report}/><ExportLinks report={report}/><FinanceCharts report={report}/><p className="field-help">Formas legadas Dinheiro e Transferência são agrupadas em Outro. A categoria é preservada no plano financeiro; nas vendas antigas, foi capturada do catálogo no backfill.</p></>;
}
