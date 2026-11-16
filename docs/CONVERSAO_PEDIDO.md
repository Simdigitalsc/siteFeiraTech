# Conversão do pedido inteiro e termo compartilhado

Implementação e publicação de 16/11/2026, release `dabb41a`. A estrutura de produtos, solicitações, unidades físicas, vendas por unidade e financeiro foi preservada. A melhoria está disponível em produção; ver [DEPLOY_CONVERSAO_PEDIDO.md](DEPLOY_CONVERSAO_PEDIDO.md).

## Fluxo

1. Aprovar a solicitação.
2. Na página da solicitação, usar **Converter pedido inteiro em venda**, um único botão após o total.
3. Selecionar todas as unidades físicas de todos os produtos nas quantidades solicitadas. Cada unidade aparece individualmente, com patrimônio/série, condições, acessórios e defeitos.
4. Informar data, representante e uma testemunha ativos e diferentes.
5. Conferir os valores individuais. A soma é o total do pedido, calculado novamente no servidor. A TI mantém a possibilidade de ajustar o valor de cada equipamento.
6. Informar uma única condição de pagamento para o pedido inteiro. Zero parcelas significa pagamento integral; valor da parcela é zero e a data fica vazia. Com parcelas, o saldo é o total do pedido, a data é obrigatória e o valor é calculado automaticamente.
7. Revisar todos os equipamentos e o pagamento global; confirmar uma única vez para baixar todas as unidades e emitir um PDF único.

Exemplo: R$ 70 + R$ 64 + R$ 400 = **R$ 534**. Em três parcelas: **R$ 178** cada. Em uma compra de R$ 100 com três parcelas: R$ 33,33, R$ 33,33 e R$ 33,34. As primeiras N−1 parcelas usam a divisão inteira em centavos; a última absorve o resíduo. Não há valor manual de parcela no novo fluxo, evitando divergências.

## Estrutura preservada e acréscimos

- `PurchaseRequest`, `PurchaseRequestItem`, `Product` e `EquipmentUnit` continuam com suas funções anteriores.
- `Sale` e `SaleSnapshot` continuam individuais por unidade física. Os FTVs existentes são preservados e as novas unidades continuam recebendo seus próprios FTVs.
- `SaleConversion` permanece para a rastreabilidade de cada item convertido.
- Nova `SaleOrder`: conferência do pedido inteiro, autor, expiração, entrada validada, rateio e snapshot JSON do termo. Após confirmar, não pode ser alterada, excluída ou truncada.
- `Sale.orderId` agrupa as vendas do mesmo pedido. `SaleDocument.orderId` associa um único PDF ao conjunto. O `saleId` obrigatório do documento aponta para a primeira venda do conjunto; o código dessa venda identifica o termo. O documento fica disponível em todas as vendas do pedido e no histórico do comprador, sem duplicar o arquivo.
- O snapshot v3 preserva os dados de cada unidade e os rateios financeiros. O snapshot global contém os dados completos do termo, incluindo cada equipamento, o total, as parcelas e os responsáveis. Os snapshots v1/v2 e documentos anteriores não são reescritos.

## Financeiro e segurança

O pagamento global é rateado deterministicamente em centavos por unidade e por parcela. A soma das linhas fecha cada equipamento; a soma de cada parcela fecha exatamente o valor daquela parcela no termo. O cronograma permite zero centavos em rateios individuais de compras muito pequenas; cada parcela global permanece positiva. Os relatórios continuam contando cada equipamento e os valores não são duplicados.

Os recebimentos permanecem na estrutura existente por venda/unidade. Na página de venda agrupada, o termo apresenta o pagamento global, enquanto o bloco de recebimentos indica que representa o rateio daquele equipamento. A mudança não introduz uma baixa financeira coletiva.

Confirmação em transação Serializable, locks ordenados das unidades, proteção concorrente e confirmação idempotente. Conflitos PostgreSQL P2034 ou SQLSTATE 40001/40P01 recebem até duas novas tentativas e mensagem amigável quando necessário. Um equipamento indisponível ou falha de PDF/storage desfaz o pedido inteiro. Não há baixa na conferência.

PDF fora de `public`, hash SHA-256 e autorização existente: admin e comprador dono podem abrir; anônimo e outro comprador não. O documento não pode ser associado à venda de outro pedido. Os parágrafos jurídicos originais são preservados; somente título e identificação dos equipamentos são apresentados no plural.

Pedidos com conversões anteriores por produto não são reconvertidos como pedido inteiro, para evitar duplicação ou alteração dos documentos assinados. O fluxo e os endpoints legados continuam compatíveis com conferências existentes; o botão principal passa a ser por pedido.

## Migration e validação

Migration nova: `202611160010_order_purchase_terms`; não reescreve migrations antigas nem exige novo seed. Aplicar com `npm.cmd run db:migrate` antes de subir a nova aplicação. Fazer backup coordenado antes de aplicar em produção. Não executar seed/reset em produção.

Rotas novas:

- `/admin/solicitacoes/[id]/converter`
- `/admin/vendas/conferencia-pedido/[id]`

Validações automatizadas: Prisma validate, lint, typecheck, build, testes de domínio/integridade/PDF, integração HTTP e smoke. Teste nativo: `npm.cmd run test:orders-native`, com `DATABASE_URL` PostgreSQL real e permissão para criar schema temporário. O teste cria e remove somente um schema `ordercheck_<uuid>`; não usa fixtures no schema público.

O PostgreSQL local em localhost:5432 não estava disponível durante o desenvolvimento. Para validar sem alterar produção, foi utilizado PostgreSQL 17.11 nativo em container descartável, isolado do banco da aplicação e acessível por túnel SSH somente em loopback. Nessa validação inicial, a migration foi aplicada somente no schema descartável. Posteriormente, o deploy autorizado aplicou a migration em produção com backup e verificação de preservação, conforme o relatório de publicação.

O PDF de QA usa dados fictícios e foi renderizado em quatro páginas A4 para inspeção de todos os equipamentos, total de R$ 534, parcelas de R$ 178, timbrado, paginação e três assinaturas. Não representa documento comercial válido.

### Resultados executados

| Verificação | Resultado |
| --- | --- |
| Prisma validate | Passou |
| Lint e typecheck | Passaram |
| Build de produção | Passou |
| `npm.cmd test` | 116 testes passaram |
| `npm.cmd run test:http` | 3 testes passaram, incluindo regressão dos fluxos anteriores |
| Smoke | Passou, incluindo proteção das duas novas rotas |
| PostgreSQL nativo 17.11 — `test:orders-native` | 19 testes passaram |
| Migration nativa + comparação Prisma | Aplicada em schema descartável, sem drift |
| Duas conexões vendendo as mesmas unidades | Uma confirmação; a outra recebeu erro amigável; sem duplicações |
| Confirmação concorrente do mesmo pedido | Ambas retornaram as mesmas vendas; um documento |
| PDF | Testes de texto/cláusulas/paginação e inspeção visual das quatro páginas passaram |

O teste nativo identificou conflito de serialização em `$queryRaw` como Prisma P2010/SQLSTATE 40001, além do P2034. O tratamento foi corrigido e a concorrência foi revalidada com sucesso. Houve também bloqueio temporário do DLL do Prisma ao tentar gerar o client enquanto os testes o utilizavam; o build foi reexecutado após os testes e passou.

Os schemas temporários foram removidos pelos testes. O container PostgreSQL descartável, seu volume anônimo, o túnel e os arquivos de segredo temporário foram removidos ao concluir o desenvolvimento. Os containers de produção continuaram saudáveis. As vendas de teste permaneceram isoladas; a publicação posterior não criou vendas fictícias na produção.
