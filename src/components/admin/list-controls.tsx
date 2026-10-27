import Link from "next/link";
import { categories, unitStatuses } from "@/lib/admin-validation";
import type { AdminParams } from "@/lib/admin";

export function ListControls({ values, products = false, units = false }: { values: AdminParams; products?: boolean; units?: boolean }) {
  return <form className="admin-filters" method="get"><label><span className="sr-only">Buscar</span><input name="q" defaultValue={values.q} placeholder={units ? "Buscar patrimônio, série ou conservação…" : "Buscar cadastro…"} maxLength={100} /></label>
    {products && <label><span className="sr-only">Categoria</span><select name="category" defaultValue={values.category}><option value="">Todas as categorias</option>{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
    <label><span className="sr-only">Status</span><select name="status" defaultValue={values.status}><option value="">Todos os status</option>{units ? Object.entries(unitStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>) : <><option value="active">Ativos</option><option value="inactive">Inativos</option>{products && <option value="exhausted">Esgotados</option>}</>}</select></label><button className="button button-soft">Filtrar</button><Link className="text-button" href="?">Limpar</Link>
  </form>;
}
export function Pagination({ result, params }: { result: { page: number; pages: number; total: number }; params: AdminParams }) {
  function href(page: number) { const query = new URLSearchParams({ q: params.q, status: params.status, category: params.category, page: String(page) }); return `?${query}`; }
  return <nav className="pagination" aria-label="Paginação"><span>{result.total} registros · Página {result.page} de {result.pages}</span><div>{result.page > 1 && <Link className="button button-soft" href={href(result.page - 1)}>← Anterior</Link>}{result.page < result.pages && <Link className="button button-soft" href={href(result.page + 1)}>Próxima →</Link>}</div></nav>;
}
export function SavedNotice({ saved }: { saved?: string }) { return saved === "1" ? <p className="notice notice-success" role="status">Cadastro salvo com sucesso.</p> : null; }
