# Etapa 5 — Dashboard Executivo, Recebimentos e Relatórios

Entrega de 28/10/2026. Mantidos o fluxo de solicitação/conversão/venda, SaleConversion, snapshots imutáveis, geração do termo, estoque derivado, baixa SOLD e autorização dos documentos. Nenhum recibo de entrega ou etapa posterior foi iniciado.

## Princípio financeiro e indicadores

Vendas válidas são Sales COMPLETED com snapshot e unidade SOLD. Todos os cálculos usam valores congelados e centavos inteiros; não somam números em ponto flutuante.

| Indicador | Cálculo |
| --- | --- |
| Valor vendido | Soma de SaleSnapshot.totalValue das vendas válidas filtradas |
| Valor recebido | Soma de parcelas PAID dessas vendas |
| Valor a receber | Soma de parcelas PENDING dessas vendas |
| Equipamentos vendidos | Número de vendas/unidades válidas |
| Compradores | Colaboradores distintos por ID |
| Ticket médio | Valor vendido dividido pelo número de vendas, arredondado em centavos |

O sistema exige conciliação: vendido = recebido + pendente. Aprovar solicitação, concluir Sale ou gerar termo nunca confirma recebimento. A situação é derivada: todas as parcelas ativas PAID = Quitado; PAID e PENDING = Parcial; nenhuma PAID e alguma PENDING = Em aberto. A classificação não é armazenada redundantemente.

## Banco e geração das parcelas

Migration nova: **202610280008_financial_reports**. Nenhuma migration anterior foi reescrita.

- **PaymentInstallment:** ID, Sale, número único por venda, vencimento DATE, valor Decimal(12,2), status PENDING/PAID/CANCELLED, paidAt TIMESTAMPTZ, createdAt/updatedAt. Índices por venda/número, status/vencimento e status/paidAt.
- **SaleFinancialPlan:** uma linha por Sale, produto/categoria capturados, valor total planejado e data. É imutável e separado de SaleSnapshot, permitindo preservar a categoria dos agrupamentos sem reescrever dados jurídicos.
- **PaymentReceiptEvent:** auditoria append-only de baixa/reversão com parcela, administrador, ação, instante do recebimento original, motivo da reversão e criação.

Ao inserir o snapshot de uma Sale concluída, o PostgreSQL cria o plano e as parcelas na mesma transação da venda. Também contempla a finalização posterior de uma Sale que já tinha snapshot. O serviço de conversão não teve suas regras ou sequência alteradas; falhas continuam revertendo a operação inteira.

Regras do plano:

1. Saldo parcelado zero: uma parcela do valor total, vencendo na data da venda. Nasce PENDING. Se a compra já estiver quitada, o admin confirma o recebimento dessa única parcela.
2. Saldo positivo: N parcelas pelas condições congeladas. As primeiras N-1 têm o valor base; a última usa lastInstallmentValue, ou o restante exato do saldo para registros legados. Exemplo: R$ 100,00 → 33,33 + 33,33 + 33,34.
3. Total maior que saldo parcelado: a diferença é uma entrada separada, número 0, com vencimento na data da venda. Não é presumida paga. Assim, entrada + parcelas sempre cobrem o valor vendido.
4. Vencimentos mensais são ancorados na primeira data: 31/01 → 28/02 → 31/03. Não se perde o dia original ao passar por um mês curto.
5. Valores/numeração/vencimentos e vínculo da parcela são imutáveis. Triggers adidos verificam número e soma das parcelas ativas contra o total congelado. Não se apagam parcelas ou auditoria.

CANCELLED está preservado no enum, mas esta entrega não adiciona cancelamento de vendas ou de parcelas; as ações são baixa e reversão. Não se pode remover dívida de uma venda válida por cancelamento arbitrário de parcelas.

## Backfill e dados históricos

A migration insere somente os novos registros financeiros para vendas COMPLETED. Não executa UPDATE em Sale, SaleSnapshot, EquipmentUnit ou SaleDocument, nem regenera PDFs. É idempotente por Sale. Condições financeiras inconsistentes que não permitam construir o cronograma causam erro explícito e rollback, em vez de inventar quitação ou valores.

Não existia registro confiável dos recebimentos anteriores. Portanto, todas as parcelas do backfill nascem pendentes. Devem ser baixadas pelo admin apenas após conferência efetiva dos pagamentos. Para categorias antigas, sem campo histórico específico no snapshot, a categoria é capturada do catálogo no momento do backfill; isso é uma captura atual, não uma reconstrução garantida da categoria na data original. Depois de capturada, não muda com edições do produto.

## Baixa e reversão

Seção **Recebimentos** em `/admin/vendas/[id]`, com número, vencimento, valor, status e instante da baixa. Entrada é identificada separadamente.

**Marcar como recebida** exige confirmação de recebimento efetivo, administrador ativo, parcela pendente e versão atual do registro. A transação bloqueia a parcela FOR UPDATE, registra paidAt no servidor e cria auditoria no banco.

**Reverter recebimento, se necessário** fica em uma seção expansível, exige confirmação e motivo com pelo menos cinco caracteres. Volta a PENDING, limpa o paidAt da parcela e mantém o instante original no evento de reversão. Repetições ou versões obsoletas são recusadas. A reversão não altera venda, termo, unidade ou snapshot.

O banco exige um admin ativo no contexto local da transação para alterar recebimentos e grava o evento atomicamente. Sem esse contexto, updates diretos são recusados. Auditoria não admite UPDATE/DELETE. paidAt representa o instante da baixa confirmada; a UI não oferece retrodatação nesta versão.

## Dashboard, gráficos e filtros

Nova área **Dashboard de Vendas**, complementar ao dashboard operacional, em `/admin/dashboard-vendas`.

Gráficos sem dependências adicionais, com barras/linhas SVG e valores textuais acessíveis:

- quantidade por categoria;
- valor vendido por categoria;
- distribuição por forma de pagamento;
- evolução por data, quantidade e valor, com escalas indicadas e tabela consultável;
- pendente por mês de vencimento;
- recebido por mês de paidAt;
- dez produtos mais vendidos por quantidade.

Filtros comuns: período inicial/final, categoria, produto, forma e situação financeira. Datas se referem à data da venda. Os gráficos de recebimento mostram todas as parcelas das mesmas vendas selecionadas, agrupadas por seus próprios vencimentos/paidAt, inclusive pendências vencidas. Meses de recebimento usam America/Sao_Paulo. **Toda a feira** limpa os filtros, permitindo a visão geral desde o início. Intervalos inválidos são recusados.

PIX, folha, boleto e outro aparecem como grupos principais. Formas legadas Dinheiro/Transferência entram em Outro nos agrupamentos/filtro; o detalhamento preserva sua descrição original. Colaboradores/equipamentos e valores vêm dos snapshots. A leitura do relatório ocorre em uma transação REPEATABLE READ, evitando que cards, gráficos e detalhamento vejam estados financeiros diferentes durante a mesma consulta.

## Relatórios e exportações

`/admin/relatorios` mostra resumo executivo, quantidade/valor por categoria e por forma, e detalhamento: FTV, data, comprador, equipamento, categoria, patrimônio/série, vendido, pagamento, recebido, pendente e situação.

`GET /admin/relatorios/exportar?format=pdf|csv` usa os mesmos filtros, consulta os mesmos dados e exige admin no servidor. Exportações refletem o momento da geração, que é informado no PDF. Cache private/no-store, attachment, nosniff e noindex. Nunca são gravadas em public ou expostas como arquivos estáticos.

- **PDF:** A4 paisagem, identidade Sim Digital com logo do asset original, Noto Sans incorporada, indicadores, período/filtros, tabelas resumidas, gráfico de categoria, detalhamento com cabeçalhos repetidos, rodapé e paginação. Nome relatorio-feira-tech-ANO.pdf.
- **CSV:** UTF-8 com BOM, ponto e vírgula, valores decimais com vírgula, campos entre aspas, aspas internas escapadas e prefixo de proteção para valores que poderiam ser interpretados como fórmulas.
- XLSX era opcional e não foi adicionado; não houve aumento de dependências.

Dashboard, tabelas e exportações são exclusivos do admin. Colaborador e visitante recebem redirect ao login administrativo, sem acesso aos dados. Os documentos próprios do colaborador continuam com a autorização anterior; recebimentos não foram expostos em sua área.

## Arquivos principais

`src/lib/finance.ts` concentra filtros, agregação e baixas; `finance-runtime.ts` vincula autorização real; `finance-export.ts` gera PDF/CSV. Componentes em `finance-report.tsx`, `receipts.tsx` e `receipt-controls.tsx`. Server Action em `src/app/actions/receipts.ts`; novas rotas no painel. O termo de compra e seu renderer não foram alterados.

## Validações realizadas

- Prisma validate aprovado; migration aplicada no **PostgreSQL 17.11 em localhost:5432**. Oito migrations em dia e migrate diff sem drift.
- Antes/depois do backfill, SHA-256 dos registros completos de Sale, SaleSnapshot, SaleDocument e EquipmentUnit permaneceram iguais: 1 venda, 1 snapshot, 1 documento e 10 unidades. Foram criados somente 1 plano e 2 parcelas PENDING; nenhuma baixa presumida.
- `scripts/validate-finance-db.ts` aprovou no PostgreSQL real baixa, reversão, auditoria append-only e integridade. A transação de teste foi revertida; indicadores e contagem de auditoria permaneceram iguais. Não foi registrada baixa fictícia permanente.
- Lint, typecheck e build aprovados, sem avisos.
- Uma recompilação encontrou EPERM em pastas de cache somente leitura do OneDrive. Foi removido apenas o cache gerado `.next/server`, após verificar o caminho dentro do workspace; o build foi repetido com sucesso. Nenhum dado/arquivo da aplicação foi removido.
- **67 testes aprovados**, abrangendo etapas anteriores, integral, residual, entrada, meses curtos, baixa/reversão, confirmação, concorrência entre chamadas, estado obsoleto, filtros, situação financeira, agrupamentos, snapshots/documentos/unidades preservados, backfill idempotente, CSV e PDF paginado.
- Integração HTTP aprovada: oito migrations, seed duas vezes, sem drift; 24 páginas administrativas, relatórios/dashboards filtrados, recebimentos, PDF/CSV autenticados e bloqueio de colaborador/visitante.
- Smoke aprovado, incluindo novas fronteiras administrativas e exportação.
- Relatório fictício de 36 vendas, seis páginas, renderizado e inspecionado página a página. Logo, indicadores, tabelas, quebras, acentos e paginação legíveis, sem cortes/sobreposições observados.

Os testes isolados usam PGlite exclusivamente no ambiente de teste; o datasource da aplicação continua PostgreSQL. O teste de chamadas concorrentes não é apresentado como teste de contenção nativa com duas conexões simultâneas. A validação nativa desta etapa foi a aplicação/preservação do backfill e uma transação financeira reversível.

## Validação manual

1. Com `.env` configurado e PostgreSQL disponível, executar db:migrate e iniciar `npm.cmd run dev`. O seed continua opcional e apenas para desenvolvimento; não cria vendas/PDFs.
2. Entrar como admin. Abrir Dashboard de Vendas e selecionar Toda a feira. Conferir que valores de vendas ainda sem baixa aparecem como pendentes.
3. Criar venda integral e outra de R$ 100,00 em três parcelas pelo fluxo já existente. Conferir cronograma único e residual 33,33/33,33/33,34. Se houver entrada, conferir parcela 0.
4. Abrir detalhes da venda e confirmar a baixa de uma parcela somente após recebimento efetivo. Verificar timestamp e auditoria. Conferir situação Parcial, depois Quitado ao baixar todas.
5. Expandir reversão, informar motivo e confirmar. A parcela volta a PENDING e o histórico registra quem reverteu; o termo e a unidade permanecem iguais.
6. Filtrar por datas, categoria, produto, pagamento e situação. Comparar cards, gráficos, resumo e linhas. Exportar PDF/CSV e conferir os mesmos filtros; abrir o PDF em todas as páginas.
7. Entrar como colaborador ou sair da sessão; tentar dashboard, relatórios e URLs de exportação. Nenhum dado financeiro deve ser acessível.

Comandos adicionais:

```powershell
node node_modules/tsx/dist/cli.mjs scripts/validate-finance-db.ts
node node_modules/tsx/dist/cli.mjs scripts/report-qa.ts
```

O teste nativo exige admin ativo e uma parcela pendente, não roda com NODE_ENV=production e reverte suas alterações. QA do PDF fica em tmp/pdfs/relatorio-qa, ignorado pelo Git, com dados fictícios.

O plano financeiro de uma feira foi dimensionado para consulta consolidada: o serviço lê as vendas filtradas e suas parcelas, e a exportação inclui todas as linhas, sem corte silencioso. Uma eventual expansão para volumes de outra ordem exigirá reavaliar agregação SQL/streaming; não foi incluída nesta etapa. Não há integração bancária, gateway, cobrança automática, recibo de entrega ou outras funcionalidades.
