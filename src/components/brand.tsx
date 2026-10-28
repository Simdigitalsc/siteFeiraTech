import Link from "next/link";
import Image from "next/image";
import { getPublicCompany } from "@/lib/settings";

export async function Brand({ admin = false }: { admin?: boolean }) {
  const { companyName } = await getPublicCompany();
  return <Link href={admin ? "/admin" : "/"} className="brand" aria-label="Feira Tech — início">
    <span className="brand-logo-frame"><Image src="/brand/sim-digital.png" alt="Sim Digital" width={600} height={145} className="brand-logo" /></span>
    <span><strong>Feira Tech</strong><small>{admin ? "ADMINISTRAÇÃO" : companyName.toLocaleUpperCase("pt-BR")}</small></span>
  </Link>;
}
