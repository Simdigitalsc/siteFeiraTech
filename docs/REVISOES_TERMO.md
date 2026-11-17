# Revisões administrativas do termo

Implementação e publicação em 17/11/2026, release **498613c**. Ver [relatório do deploy](DEPLOY_REVISOES_TERMO.md).

## Uso

Na página de uma venda concluída, o administrador encontra **Revisar termo e gerar nova versão**, em `/admin/vendas/[id]/termo`.

É possível corrigir:

- Representante e testemunha, selecionando pessoas autorizadas ativas e diferentes. O botão de troca facilita inverter os responsáveis quando o setor possui somente duas pessoas.
- Saldo a parcelar, quantidade e valor das parcelas, forma de pagamento e primeira data de vencimento. As próximas datas são mensais, respeitando o último dia de cada mês quando necessário.

O **valor total permanece fixo**, como solicitado. Comprador, equipamentos/unidades físicas, valores individuais, data original da venda, empresa e cláusulas jurídicas não são editados. O PDF indica a versão e a data de emissão da nova via. O termo original e todas as versões anteriores continuam disponíveis.

Informar um motivo obrigatório e confirmar a conferência para emitir a nova versão. Administrador e motivo ficam no histórico. Em pedidos convertidos em conjunto, a revisão feita a partir de qualquer equipamento vale para o termo inteiro, com todos os itens e seu pagamento global.

Se houver parcelas recebidas, os responsáveis ainda podem ser corrigidos, mas o pagamento fica bloqueado. Para alterar o pagamento, usar primeiro a reversão auditada existente. Nenhum recebimento é automaticamente apagado, desfeito ou transferido para outro cronograma.

## Estrutura e integridade

- `TermRevision`: nova emissão append-only, versão sequencial por termo, administrador/nomes congelados, pessoas selecionadas, motivo, snapshot completo, cronograma global e hash da operação.
- `SalePaymentRevision`: plano por unidade vinculado à revisão, somente quando as condições de pagamento mudam.
- `PaymentInstallment.planRevisionId`: identifica parcelas do novo plano. As parcelas originais mantêm a referência nula e permanecem intactas. Uma unicidade parcial preserva a regra de parcelas originais únicas por venda/número; cada plano novo também possui parcelas únicas.
- `SaleDocument.termRevisionId`: associa o novo PDF à emissão. Documentos revisados não podem ser alterados ou apagados.
- `Sale`, `SaleSnapshot`, `SaleOrder`, `EquipmentUnit`, FTVs e valores vendidos não são reescritos, nem há nova baixa de estoque.

O plano vigente é o de maior versão de cada venda; na ausência de revisão financeira, continua sendo o plano original. Relatórios, filtros de forma de pagamento, listagem de vendas e recebimentos consideram a condição vigente. Planos anteriores aparecem em histórico somente de leitura e não somam novamente receita ou saldo a receber. O financeiro permanece por unidade, com rateio que fecha exatamente o pagamento global do pedido.

Uma correção apenas de responsável não gera novos lançamentos financeiros, mesmo quando existem pagamentos recebidos. O snapshot do termo é independente dos cadastros mutáveis de pessoas autorizadas.

## Segurança e concorrência

Autenticação administrativa nas ações e no serviço, revalidação de administrador ativo e sessão, Zod estrito, campos explícitos e valor total conferido no servidor. Pessoas são revalidadas e bloqueadas para leitura durante a confirmação.

Revisão e recebimento usam o mesmo lock por venda ou pedido. Assim, uma baixa concorrente não pode desaparecer em um novo plano. Versão de origem impede sobrescrita por um segundo administrador; UUID da operação e hash permitem repetição idempotente do mesmo envio. Snapshot, plano, parcelas e documento são confirmados em uma transação. Falhas de PDF/storage desfazem a operação e arquivos sem referência são conciliados.

O PostgreSQL reforça o escopo de venda/pedido, versões, total imutável, fechamento dos cronogramas, documento privado e proteção append-only. Um cronograma substituído não aceita novas baixas nem via SQL direto. As proteções e auditorias anteriores permanecem vigentes.

Os PDFs permanecem fora de `public`, com SHA-256 e autorização existente: admin e comprador dono podem ler; outro colaborador e anônimo não podem. Nenhuma senha ou configuração de autenticação foi alterada.

## Migration e execução

Migration nova **202611170011_term_revisions**. Não reescreve migrations antigas ou dados históricos e não exige novo seed. Antes de publicar, fazer backup coordenado e executar `npm.cmd run db:migrate`. Não executar reset ou seed em produção.

Validações executadas:

| Verificação | Resultado |
| --- | --- |
| Prisma validate | Passou |
| Lint, typecheck e build | Passaram |
| Testes automatizados | 129 passaram |
| Integração HTTP existente | 3 passaram |
| PostgreSQL nativo e HTTP da revisão | 16 passaram |
| Migration reaplicada e schema Prisma | Sem pendência ou drift no banco descartável |
| Duas revisões simultâneas | Uma emissão; outra recebeu erro de versão obsoleta |
| Mesma operação concorrente | Retornou a mesma revisão, sem duplicar PDF |
| Recebimento versus revisão financeira | Apenas a operação compatível concluiu; valores e auditoria preservados |
| PDF | Inspeção visual de três páginas individuais e quatro páginas com vários equipamentos; versão, responsáveis, pagamentos, timbrado, paginação e assinaturas legíveis |

O teste HTTP inclui acesso administrativo, formulário com total readonly, emissão real por Server Action, repetição idempotente, atualização da venda/histórico e documentos privados. Também verifica bloqueio de GET/POST para anônimo e colaborador.

O PostgreSQL local em localhost:5432 não estava disponível. A validação nativa ocorreu inteiramente em Docker no servidor, com projeto **feira-tech-revisioncheck**, banco/rede/volume próprios e nenhuma porta publicada. Somente código foi enviado; o segredo do banco foi gerado e mantido no servidor, sem transferência do arquivo de credenciais. As migrations e fixtures utilizaram schema descartável `revisioncheck_<uuid>`, removido ao final. Aplicação e banco de produção permaneceram saudáveis e não foram migrados ou reiniciados.

Para repetir, com PostgreSQL nativo e build atual: `npm.cmd run test:revisions-native`. Como alternativa, `compose.revisions-check.yml` constrói a imagem de testes e executa a suíte em projeto separado; criar `.env.check` com um `REVISIONCHECK_PASSWORD` aleatório exclusivo e protegido antes de executar `docker compose --env-file .env.check -f compose.revisions-check.yml run --build --rm check`. Encerrar somente esse projeto com o mesmo arquivo Compose e `down -v`.

Os PDFs de QA em `tmp/pdfs/revision-single` e `tmp/pdfs/revision-order` usam dados fictícios e não possuem validade comercial. Não houve alteração de uma venda real nesta implementação.
