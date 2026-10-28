import type { Metadata } from "next";
import { getPublicCompany } from "@/lib/settings";
import "./globals.css";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const { companyName } = await getPublicCompany();
  return {
    title: { default: `Feira Tech | ${companyName}`, template: "%s | Feira Tech" },
    description: `Uma nova oportunidade para a tecnologia. Feira interna de equipamentos da ${companyName}.`,
  };
}
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR" data-scroll-behavior="smooth"><body><a className="skip-link" href="#conteudo">Pular para o conteúdo</a>{children}</body></html>;
}
