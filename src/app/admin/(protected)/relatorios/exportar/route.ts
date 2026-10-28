import { requireAdmin } from "@/lib/auth";
import { financeService } from "@/lib/finance-runtime";
import { financeCsv, financePdf } from "@/lib/finance-export";
export async function GET(request:Request) {
  await requireAdmin();
  const params=new URL(request.url).searchParams;const format=params.get("format");
  if(format!=="pdf"&&format!=="csv")return new Response("Formato inválido.",{status:400,headers:{"Cache-Control":"private, no-store"}});
  try {
    const report=await financeService.report(Object.fromEntries(params));
    const bytes=format==="pdf"?new Uint8Array(await financePdf(report)):financeCsv(report);
    return new Response(bytes,{headers:{"Content-Type":format==="pdf"?"application/pdf":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="relatorio-feira-tech-${new Date(report.generatedAt).getUTCFullYear()}.${format}"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"}});
  }catch{return new Response("Não foi possível gerar o relatório. Confira os filtros e tente novamente.",{status:400,headers:{"Cache-Control":"private, no-store"}});}
}
