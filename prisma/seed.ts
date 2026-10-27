import "dotenv/config";
import { PrismaClient, Category, EquipmentStatus } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { emailSchema, passwordSchema } from "../src/lib/validation";

const db = new PrismaClient();

// Identificadores sintéticos gerados para testes; não representam pessoas reais.
function syntheticCpf(base: string) {
  let value = base;
  for (const length of [9, 10]) {
    const sum = [...value].reduce((total, digit, i) => total + Number(digit) * (length + 1 - i), 0);
    const check = (sum * 10) % 11;
    value += check === 10 ? "0" : String(check);
  }
  return value;
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Seed fictício bloqueado em produção.");
  const password = passwordSchema.parse(process.env.SEED_PASSWORD);
  if (password.includes("SUBSTITUA")) throw new Error("Defina SEED_PASSWORD no .env antes do seed.");
  const adminEmail = emailSchema.parse(process.env.SEED_ADMIN_EMAIL);
  const collaboratorEmail = emailSchema.parse(process.env.SEED_COLLABORATOR_EMAIL);
  if (![adminEmail, collaboratorEmail].every((email) => email.endsWith("@example.test"))) throw new Error("Seed aceita apenas e-mails fictícios @example.test.");
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    await tx.admin.upsert({ where: { email: adminEmail }, update: {}, create: { name: "Administrador Demonstração", email: adminEmail, passwordHash } });
    for (const [i, name, email, department, active] of [
      [1, "Colaborador Exemplo Um", collaboratorEmail, "Tecnologia", true],
      [2, "Colaboradora Exemplo Dois", "colaboradora2@example.test", "Operações", true],
      [3, "Colaborador Exemplo Inativo", "inativo@example.test", "Administrativo", false],
    ] as const) {
      await tx.collaborator.upsert({ where: { email }, update: {}, create: {
        fullName: name, email, department, active, passwordHash,
        cpf: syntheticCpf(String(i).padStart(9, "0")), phone: "00000000000",
      } });
    }
    for (const [index, name, role] of [[11, "Representante Exemplo", "Representante da Sim Digital"], [12, "Pessoa Autorizada Exemplo A", "Analista"], [13, "Pessoa Autorizada Exemplo B", "Assistente"]] as const) {
      const cpf = syntheticCpf(String(index).padStart(9, "0"));
      await tx.authorizedPerson.upsert({ where: { cpf }, update: {}, create: { cpf, name, role } });
    }
    const products = [
      { id: "demo-monitor-dell", name: 'Monitor Dell 22"', category: Category.MONITOR, brand: "Dell", model: "P2219H", price: "120.00", specifications: { Tela: '22"', Resolução: "1920 × 1080", Conexões: "HDMI / DisplayPort" }, count: 3 },
      { id: "demo-monitor-lg", name: 'Monitor LG 24"', category: Category.MONITOR, brand: "LG", model: "24MK430H", price: "180.00", specifications: { Tela: '24"', Painel: "IPS", Resolução: "1920 × 1080" }, count: 2 },
      { id: "demo-desktop-dell", name: "Desktop Dell OptiPlex", category: Category.DESKTOP, brand: "Dell", model: "3060 SFF", price: "350.00", specifications: { Processador: "Intel Core i5", Memória: "8 GB", Armazenamento: "SSD 240 GB" }, count: 2 },
      { id: "demo-phone-motorola", name: "Motorola Moto G32", category: Category.PHONE, brand: "Motorola", model: "Moto G32", price: "280.00", specifications: { Tela: '6,5"', Memória: "4 GB", Armazenamento: "128 GB" }, count: 3 },
    ];
    for (const [index, product] of products.entries()) {
      const { count, ...data } = product;
      await tx.product.upsert({ where: { id: data.id }, update: {}, create: { ...data, description: "Equipamento usado da feira interna. Consulte a avaliação individual de cada unidade antes de solicitar.", images: { create: { url: "/images/equipment.svg", alt: `Ilustração de equipamento; fotos reais de ${data.name} serão cadastradas pela TI.`, position: 0 } } } });
      for (let unit = 1; unit <= count; unit++) {
        const assetNumber = `DEMO-${index + 1}00${unit}`;
        await tx.equipmentUnit.upsert({ where: { assetNumber }, update: {}, create: {
          productId: data.id, assetNumber, serialNumber: `FICTICIO-${index + 1}-${unit}`,
          accessories: product.category === Category.PHONE ? "Carregador e cabo USB" : "Cabo de alimentação",
          condition: unit === 1 ? "Bom, com sinais de uso" : "Regular, com marcas externas",
          knownDefects: unit === 1 ? "Riscos leves na carcaça" : "Marcas e pequenos riscos na carcaça; verificar na retirada",
          operatingCondition: "Funções básicas verificadas pela TI (dados demonstrativos)",
          status: unit === count && count === 3 ? EquipmentStatus.INACTIVE : EquipmentStatus.AVAILABLE,
        } });
      }
    }
    await tx.settings.upsert({ where: { id: "fair" }, update: {}, create: {
      id: "fair", welcomeMessage: "Encontre equipamentos com preços especiais e dê uma nova oportunidade à tecnologia.",
      pickupInstructions: "A equipe de TI confirmará disponibilidade, pagamento e data de retirada.",
    } });
  });
  console.info("Seed fictício concluído. Credenciais: SEED_ADMIN_EMAIL, SEED_COLLABORATOR_EMAIL e SEED_PASSWORD do .env. Registros existentes preservados.");
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Falha no seed."); process.exitCode = 1; }).finally(() => db.$disconnect());
