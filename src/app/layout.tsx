import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Feira Tech | Sim Digital", template: "%s | Feira Tech" },
  description: "Uma nova oportunidade para a tecnologia. Feira interna de equipamentos da Sim Digital.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body><a className="skip-link" href="#conteudo">Pular para o conteúdo</a>{children}</body></html>;
}
