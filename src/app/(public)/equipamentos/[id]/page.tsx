import { permanentRedirect } from "next/navigation";
export default async function LegacyProduct({ params }: { params: Promise<{ id: string }> }) {
  permanentRedirect(`/produtos/${encodeURIComponent((await params).id)}`);
}
