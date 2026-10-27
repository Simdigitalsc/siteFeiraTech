import Link from "next/link";
import { Monitor } from "lucide-react";

export function Brand({ admin = false }: { admin?: boolean }) {
  return <Link href={admin ? "/admin" : "/"} className="brand" aria-label="Feira Tech — início">
    <span className="brand-icon"><Monitor size={22} strokeWidth={1.6} /></span>
    <span><strong>Feira Tech</strong><small>{admin ? "ADMINISTRAÇÃO" : "SIM DIGITAL"}</small></span>
  </Link>;
}
