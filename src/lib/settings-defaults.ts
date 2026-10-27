// Fallback único da interface quando o banco/cadastro ainda não está disponível.
// Manter alinhado aos defaults declarativos de Settings no schema Prisma.
export const companyDefaults = {
  companyName: "Sim Digital",
  companyCity: "Florianópolis",
  companyState: "SC",
} as const;
