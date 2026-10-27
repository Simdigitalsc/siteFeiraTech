import { privateDocuments } from "@/lib/sale-runtime";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return new Response(null, { status: 404 });
  try {
    const document = await privateDocuments.read(id);
    if (!document) return new Response("Documento não encontrado ou acesso não autorizado.", { status: 404, headers: { "Cache-Control": "private, no-store" } });
    const disposition = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    return new Response(new Uint8Array(document.bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(document.fileName)}`, "Content-Length": String(document.bytes.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" } });
  } catch { return new Response("Não foi possível recuperar o documento. Procure a TI.", { status: 503, headers: { "Cache-Control": "private, no-store" } }); }
}
