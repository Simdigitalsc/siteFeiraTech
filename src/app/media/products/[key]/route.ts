import { imageStorage } from "@/lib/admin-runtime";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[a-f0-9-]{36}\.webp$/.test(key)) return new Response(null, { status: 404 });
  try {
    const bytes = await imageStorage.read(key);
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=86400", "Content-Length": String(bytes.length),
    } });
  } catch { return new Response(null, { status: 404 }); }
}
