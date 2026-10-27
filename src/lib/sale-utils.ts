export const paymentLabels = { PAYROLL_DEDUCTION: "Desconto em folha", PIX: "PIX", BOLETO: "Boleto", OTHER: "Outro", CASH: "Dinheiro", BANK_TRANSFER: "Transferência bancária" } as const;
export const newPaymentMethods = ["PAYROLL_DEDUCTION", "PIX", "BOLETO", "OTHER"] as const;
export const saleCode = (number: number) => `FTV-${String(number).padStart(6, "0")}`;
export const formatCpf = (cpf: string) => cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
export const formatDate = (date: Date | string) => new Date(date).toLocaleDateString("pt-BR", { timeZone: "UTC" });
