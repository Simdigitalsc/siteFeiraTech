# Deploy das revisões de termo

17/11/2026. Release publicada: **498613c7112943386d4e02720b2882d5a225b03c**.

## Resultado e acesso

Aplicação disponível em **http://45.235.54.130:3001**, com a conta administrativa existente. Em **Vendas → venda concluída → Revisar termo e gerar nova versão**, corrigir representante, testemunha e condições de pagamento, informar o motivo e confirmar a emissão. O valor total permanece fixo; termos e snapshots anteriores são preservados.

Não foi emitido termo fictício nem alterada uma venda real durante o deploy. Se houver parcelas recebidas, o pagamento permanece protegido; corrigir responsáveis continua permitido, conforme [REVISOES_TERMO.md](REVISOES_TERMO.md).

## Infraestrutura

- Release ativa: `~/feira-tech/releases/498613c`, apontada por `~/feira-tech/current`.
- `CURRENT_RELEASE` e `DEPLOYMENT_CONFIG_COMMIT`: SHA completo acima.
- Imagem app: `sha256:3c5abd803656f505cd75f9af4334df5df00c3699c042e315a279e33162d0357e`.
- Imagem migrate: `sha256:175477f51a72d8b5220a9b2f4a0a2ffbb660b9fa8aad669fb1d1f3e73f5c90a2`.
- Compose `compose.production.yml` + `compose.ip.yml`, projeto `feira-tech-prod`; porta pública 3001, interna 3000.
- App e PostgreSQL healthy, restart policy `unless-stopped`. Migrations encerradas com código zero.
- Mesmo container PostgreSQL `24de92ec8478eb597195e0b7e5fcdc76e7d3a7b5314f0f86d90f85aa73357473`, sem porta publicada.
- Mesmos volumes persistentes `feira-tech-prod_postgres_data`, `feira-tech-prod_sale_documents`, `feira-tech-prod_product_images`.
- `.env.production` separado e privado, sem troca de credenciais ou variáveis. HTTP/IP mantém temporariamente `SESSION_COOKIE_SECURE=false`. DNS, domínio, HTTPS, proxy e outros sistemas não foram alterados.

## Backup e migration

Backup coordenado com somente a aplicação pausada:

```text
/home/ppereira/feira-tech/backups/20261117T134730Z-before-498613c/
```

Diretório privado contendo `database.dump`, `database.list`, `storage.tgz`, `storage.list`, `.env.production`, `SHA256SUMS` e fingerprints antes/depois. `pg_restore --list`, leitura do tar e checksums passaram. É um backup local; não substitui cópia externa ou ensaio de restauração.

Aplicada **202611170011_term_revisions**; total de **11 migrations** concluídas. Prisma migrate diff em produção: **sem diferença detectada**, código zero. Nenhum seed, reset ou importação foi executado.

`deploy/verify-term-revision-preservation.sql` comparou contagens e SHA-256 agregados de **16 tabelas** antes/depois, ainda com o app pausado: Admin, Settings, Collaborator, Product, ProductImage, EquipmentUnit, PurchaseRequest, PurchaseRequestItem, Sale, SaleSnapshot, SaleOrder, SaleConversion, SaleDocument, SaleFinancialPlan, PaymentInstallment e PaymentReceiptEvent. Foram ignoradas somente as novas colunas opcionais `termRevisionId` e `planRevisionId`. Arquivos idênticos: dados, vínculos dos pedidos, snapshots e histórico preservados. Nenhum dado pessoal ou hash individual foi impresso.

Imagens antigas retidas como `feira-tech-prod-app:before-498613c` e `feira-tech-prod-migrate:before-498613c`; release `dabb41a` preservada. Uma reversão precisa considerar a migration aplicada e eventuais revisões emitidas. Não apagar revisões, PDFs ou cronogramas para reverter a interface.

## Testes das imagens publicadas

Antes da parada, as mesmas imagens de produção foram testadas no projeto **feira-tech-deploycheck**, com PostgreSQL 17 real, rede interna e volumes próprios, sem portas publicadas. Credenciais exclusivas permaneceram no servidor; somente código foi enviado.

- **16 testes de revisão passaram**: migration reaplicável sem drift, snapshots imutáveis, termo individual e de pedido inteiro, total fixo, histórico, autorização e PDF privado.
- Concorrência com conexões PostgreSQL nativas: revisões simultâneas não duplicam versões; repetição da mesma operação retorna a mesma revisão; recebimento versus alteração financeira não perde dinheiro nem auditoria.
- Fluxo HTTP com Server Action: emissão da revisão, formulário protegido, histórico atualizado e bloqueios para anônimo/colaborador.
- Regressão adicional passou: cadastro/login, fotografia, carrinho, solicitação sem baixa, aprovação, confirmação, snapshot, unidade SOLD e PDF autorizado para admin/dono, bloqueado para terceiros.
- Build Docker passou. Validações anteriores da implementação: Prisma validate, lint, typecheck, build, 129 testes, três testes HTTP e smoke passaram; inspeção visual dos PDFs registrada em `REVISOES_TERMO.md`.

Recursos do projeto descartável removidos com seu próprio Compose. Volumes de produção preservados.

## Produção e restart

- Externamente, `/`, `/admin/login`, `/entrar`, `/cadastro`: HTTP 200; `/admin/vendas` e a nova rota de revisão sem sessão: 307 para login.
- Sonda autenticada de leitura em sete páginas administrativas passou, incluindo financeiro/relatórios. Nenhum hash foi exposto.
- Pedido aprovado real: botão único e formulário global confirmados, sem gravar conferência ou venda.
- Venda concluída real: botão de revisão e formulário com representante, testemunha, motivo, confirmação e total readonly confirmados.
- PDF histórico: leitura administrativa, tamanho e SHA-256 corretos, acesso anônimo bloqueado.
- App reiniciado; mesma sonda e acesso externo passaram novamente. Dados e PDF permaneceram disponíveis. PostgreSQL não foi reiniciado.

A sonda `deploy/order-production-probe.cjs` utiliza o helper existente para emitir uma sessão administrativa de cinco minutos, com token somente em memória, revogada em `finally`. Não consulta nem redefine a senha. Não se afirma login de produção com senha real ou teste manual de cliques no navegador; gravações foram verificadas no ambiente isolado.

## Operação

```bash
cd ~/feira-tech/current
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.ip.yml ps -a
```

Logs privados em `~/feira-tech/`: `build-498613c.log`, `qa-start-498613c.log`, `revisions-native-498613c.log`, `business-498613c.log`, `migrate-498613c.log`, `start-498613c.log`, `schema-498613c.log`, `production-498613c.log`, `restart-498613c.log`, `production-restart-498613c.log` e `qa-cleanup-498613c.log`.

Atualizar o navegador com **Ctrl+F5**. Pendências de infraestrutura já existentes: domínio/HTTPS e backup externo; não impedem o acesso HTTP/IP autorizado.
