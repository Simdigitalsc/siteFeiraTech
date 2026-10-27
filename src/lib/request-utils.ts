export const requestStatuses = { PENDING: "Aguardando análise", APPROVED: "Aprovada", REJECTED: "Recusada", CANCELLED: "Cancelada" } as const;
export const requestCode = (number: number) => `FT-${String(number).padStart(6, "0")}`;
export const maskCpf = (cpf: string) => `***.***.${cpf.slice(6, 9)}-**`;
export const requestDisclaimer = "O envio da solicitação não garante a reserva dos equipamentos. A equipe de TI confirmará a disponibilidade e as condições da compra.";
export function stockLabel(stock: number) { return stock === 0 ? "Esgotado" : stock <= 2 ? "Últimas unidades" : "Disponível"; }
export function filterCatalog<T extends { name: string; brand: string; model: string; category: string; stock: number; price: string }>(products: T[], filters: { query: string; category: string; availability: string; order: string }) {
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  return products.filter((product) => (!filters.category || product.category === filters.category)
    && (!filters.availability || (filters.availability === "available" ? product.stock > 0 : product.stock === 0))
    && normalize(`${product.name} ${product.brand} ${product.model}`).includes(normalize(filters.query.trim())))
    .sort((a, b) => filters.order === "low" ? Number(a.price) - Number(b.price) : filters.order === "high" ? Number(b.price) - Number(a.price) : 0);
}
export function isPublicProduct(product: { active: boolean; published: boolean; name: string; brand: string; model: string; price: { toString(): string } }) {
  const price = Number(product.price);
  return product.active && product.published && [product.name, product.brand, product.model].every((value) => value.trim().length > 0) && Number.isFinite(price) && price >= 0;
}
export function whatsappLink(phone: string | null, request: { number: number; collaborator: { fullName: string; department: string }; items: { name: string; quantity: number; unitPrice: string }[]; total: string }) {
  // Configuração pode estar formatada, mas nunca pode conter URL, letras ou esquemas.
  if (!phone || !/^[+\d\s().-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, "");
  if (!/^[1-9]\d{9,14}$/.test(digits)) return null;
  const money = (value: string) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
  const message = ["Olá, equipe de TI!", "", "Enviei uma solicitação pela Feira Tech.", "", `Solicitação: #${requestCode(request.number)}`, "", `Colaborador: ${request.collaborator.fullName}`, `Setor: ${request.collaborator.department || "Não informado"}`, "", "Itens:", ...request.items.map((item) => `${item.quantity}x ${item.name} — ${money(item.unitPrice)} cada`), "", `Total da solicitação: ${money(request.total)}`, "", "Aguardo a confirmação de disponibilidade e as orientações para conclusão da compra."].join("\n");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
