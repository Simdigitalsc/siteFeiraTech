import Link from "next/link";
import { financeService } from "@/lib/finance-runtime";
import { FinanceFilterForm, ExecutiveIndicators, ExecutiveTables, DetailedSales, ExportLinks } from "@/components/finance-report";
export default async function Reports({ searchParams }: {searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  let report;
  try {report=await financeService.report(await searchParams);}catch{return <><h1>Relatórios</h1><p className="notice notice-error">Confira os filtros, o período e a disponibilidade do banco.</p><Link href="/admin/relatorios" className="button">Limpar filtros</Link></>;}
  return <><h1>Relatórios</h1><p>Consolidado executivo da Feira Tech. Exportações respeitam os mesmos filtros e refletem o momento da geração.</p><FinanceFilterForm filters={report.filters} products={await financeService.products()} base="/admin/relatorios"/><h2>Resumo executivo</h2><ExecutiveIndicators report={report}/><ExportLinks report={report}/><ExecutiveTables report={report}/><DetailedSales report={report}/></>;
}
