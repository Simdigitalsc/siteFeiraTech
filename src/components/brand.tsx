import Link from "next/link";
import { Monitor } from "lucide-react";
import { getPublicCompany } from "@/lib/settings";

export async function Brand({ admin = false }: { admin?: boolean }) {
  const { companyName } = await getPublicCompany();
  return <Link href={admin ? "/admin" : "/"} className="brand" aria-label="Feira Tech — início">
    <span className="brand-icon"><Monitor size={22} strokeWidth={1.6} /></span>
    <span><strong>Feira Tech</strong><small>{admin ? "ADMINISTRAÇÃO" : companyName.toLocaleUpperCase("pt-BR")}</small></span>
  </Link>;
}
