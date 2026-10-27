import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { safeReturnTo } from "@/lib/validation";

// Checagem antes do streaming; páginas e consultas continuam revalidando o perfil.
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/admin/login") return NextResponse.next();
  const admin = path === "/admin" || path.startsWith("/admin/");
  const role = admin ? "ADMIN" : "COLLABORATOR";
  try {
    const session = await readSession(role, request.cookies.get(admin ? "ft_admin" : "ft_collaborator")?.value);
    if (session) return NextResponse.next();
  } catch {
    return new NextResponse("Serviço temporariamente indisponível. Tente novamente em instantes.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const url = request.nextUrl.clone();
  url.pathname = admin ? "/admin/login" : "/entrar";
  url.search = admin ? "" : `?next=${encodeURIComponent(safeReturnTo(path))}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/admin/:path*", "/carrinho/:path*", "/minha-conta/:path*"] };
