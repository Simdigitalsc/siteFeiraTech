# Ajustes de responsáveis e parcelas — 28/10/2026

Esta correção altera somente as duas regras solicitadas. Sale, SaleConversion, PurchaseRequest, EquipmentUnit, FTV, transação, bloqueios/constraints concorrentes, autorização de documentos, armazenamento privado e proteção append-only permanecem.

## Representante e uma testemunha

Novas conversões exigem duas AuthorizedPerson ativas e distintas: representante e testemunha. Formulário, conferência, Zod, serviços e PDF utilizam witnessId, witnessName e witnessCpf. O representante continua com nome, CPF e cargo congelados no snapshot. Snapshot novo usa version=2.

O PDF contém três blocos de assinatura: comprador, representante (nome/cargo) e testemunha (nome/CPF). Não há uma segunda testemunha vazia. Texto/timbrado do DOCX e todas as demais cláusulas jurídicas foram preservados. A identificação do renderer no hash foi atualizada para distinguir esta versão do termo.

A migration **202610280007_single_witness_installments** renomeia witness1Id/Name/Cpf para witnessId/Name/Cpf. Dados antigos de witness2 são preservados em legacyWitness2Id/Name/Cpf, agora opcionais; nenhum snapshot antigo é atualizado e nenhum PDF emitido é regenerado. Detalhes antigos podem mostrar a segunda testemunha histórica quando preenchida. Novas vendas não preenchem esses campos. Conferências ainda não confirmadas do formulário anterior expiram e devem ser refeitas; conversões confirmadas e PDFs existentes permanecem preservados.

O seed de um banco novo cria duas pessoas autorizadas. Rodá-lo novamente preserva cadastros adicionais e suas senhas/status; não exclui a terceira pessoa criada por um seed antigo.

## Parcelas

- Saldo zero limpa quantidade e valor para zero e primeira data para vazio. Os três controles ficam desabilitados. O payload JSON é normalizado antes do envio, além da atualização imediata do estado. O servidor continua recusando payload manipulado/inconsistente.
- Saldo positivo habilita os controles e exige quantidade >=1, valor positivo e primeira data válida. A quantidade inicial passa a 1; saldo e quantidade recalculam o valor automaticamente.
- Cálculo usa BigInt em centavos, compartilhado entre formulário e validação. O valor base é o quociente inteiro do saldo pelo número de parcelas. As primeiras N-1 parcelas usam a base; a última recebe o restante exato.
- Exemplo: R$ 600,00 / 3 = 3 × R$ 200,00. R$ 100,00 / 3 = 2 × R$ 33,33 + R$ 33,34.
- Ajuste manual exige marcar a opção correspondente. É aceito apenas arredondamento cuja diferença entre valor base e última parcela não ultrapasse N-1 centavos, mantendo todas positivas. Por exemplo, base R$ 33,34 para R$ 100,00/3 deixa a última em R$ 33,32; base R$ 33,00 é recusada. Não há tolerância que deixe saldo em aberto.
- lastInstallmentValue é calculado no servidor, salvo em Sale e SaleSnapshot e exibido na conferência, histórico e PDF quando difere do valor base. Para pagamento integral é NULL; registros legados permanecem NULL, sem reconstrução de condições históricas.
- Forma de pagamento permanece conforme a seleção do admin: PIX/Outro no integral, desconto em folha no exemplo parcelado, sem substituição automática silenciosa da escolha.

As constraints financeiras anteriores foram preservadas e complementadas para a última parcela e os snapshots de versão 2. Os valores congelados não podem ser corrigidos por edição posterior do cadastro.

## Migration e validação no PostgreSQL real

Servidor encontrado: **PostgreSQL 17.11 (Debian), localhost:5432, banco feiratech, schema public**. Antes da migration existiam seis migrations aplicadas e nenhuma Sale, SaleSnapshot, SaleDocument ou SaleConversion.

Executados com sucesso:

```powershell
npm.cmd run db:validate
npm.cmd run db:migrate
npm.cmd exec prisma migrate status
npm.cmd exec prisma migrate diff -- --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
node node_modules/tsx/dist/cli.mjs scripts/validate-sale-rules.ts
```

Sete migrations em dia, sem drift. Nenhuma migration anterior foi reescrita e nenhum reset foi executado.

O script nativo exercita em transações temporárias: aprovação/item, conversão, Sale COMPLETED, snapshot com uma testemunha, unidade SOLD, metadado de documento e conclusão da solicitação. Força as constraints adidas com SET CONSTRAINTS ALL IMMEDIATE e verifica que UPDATE no snapshot é recusado. Casos: integral, 600/3 e residual 100/3. Todos são revertidos intencionalmente, sem criar vendas/documentos permanentes nem arquivos físicos. Contagens de vendas/snapshots/documentos/conversões foram preservadas. Sequências autoincrementais podem apresentar lacunas normais por rollback.

Este script verifica integridade no PostgreSQL nativo; não substitui o teste separado de concorrência simultânea com duas conexões nem a homologação Docker.

## Testes e inspeção

- Prisma validate, lint, typecheck e build aprovados; **60 testes** aprovados, além da integração HTTP, smoke e três cenários de integridade no PostgreSQL real.
- Testes de parcelas verificam limpeza de estado/payload, controles desabilitados/obrigatórios, cálculo exato, residual, ajuste manual, integral PIX/Outro e folha.
- Testes de venda usam somente duas pessoas autorizadas, exigem ambas e recusam igualdade/inatividade. Exercitam confirmação, snapshots v2, integral, parcelas exatas/residuais, idempotência, concorrência entre chamadas e rollback de PDF/storage.
- Teste de upgrade cria snapshot/documento anteriores à migration, compara integralmente os dados após os renomes e confirma que append-only/referências congeladas continuam protegidos.
- Testes de PDF conferem cláusulas originais, somente três linhas de assinatura, ausência de TESTEMUNHA 1/2 e valor residual explícito.
- Integração HTTP aplica as sete migrations, executa seed duas vezes sem duplicar, verifica drift, 22 páginas administrativas, conferência com uma testemunha, histórico e downloads autorizados/isolados.
- Smoke de páginas públicas e fronteiras de acesso aprovado.
- Exemplos normal e residual foram renderizados em três páginas cada e inspecionados visualmente, sem cortes/sobreposições observados.

Para repetir a inspeção dos exemplos fictícios:

```powershell
node node_modules/tsx/dist/cli.mjs scripts/pdf-qa.ts
node node_modules/tsx/dist/cli.mjs scripts/pdf-qa.ts --residual
```

Saídas de QA ficam em tmp/pdfs e tmp/pdfs/residual, ignoradas pelo Git. Não são documentos para assinatura.

Não foi iniciado recibo de entrega nem outra funcionalidade.
