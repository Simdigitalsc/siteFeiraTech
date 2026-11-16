# Deploy da conversão do pedido inteiro

16/11/2026. Publicação autorizada da release **dabb41afd5a7e2e0aea17c2d704cd1e258e9a8ad**.

## Resultado

- Endereço mantido: **http://45.235.54.130:3001**.
- Nova ação única em Solicitações aprovadas: **Converter pedido inteiro em venda**.
- Todos os produtos e unidades do pedido são confirmados juntos; pagamento global calculado sobre a soma e um único termo em PDF.
- Vendas, FTVs, snapshots e cronogramas por unidade permanecem na estrutura existente. Cada venda do grupo disponibiliza o mesmo termo.
- Pedidos convertidos anteriormente, documentos assinados e históricos não foram reescritos ou agrupados retroativamente.

## Release e infraestrutura

- Checkout ativo: `~/feira-tech/releases/dabb41a`; `~/feira-tech/current` aponta para essa pasta. `CURRENT_RELEASE` e `DEPLOYMENT_CONFIG_COMMIT` atualizados para o SHA completo acima.
- App: `sha256:a95fffb7bc09d52138d773ab155c4285dfa4122695248e3d199b95c67408f60dc`.
- Migrations: `sha256:542ff2ebb2993e1a631c49e4858bf8de203c63693c7e5c45a2d22b5dac8eb38e`.
- App e PostgreSQL healthy, restart policy `unless-stopped`. Mesmo container PostgreSQL, sem porta publicada.
- Mesmo projeto `feira-tech-prod`, mesmos volumes `feira-tech-prod_postgres_data`, `feira-tech-prod_sale_documents` e `feira-tech-prod_product_images`.
- Compose: `compose.production.yml` + `compose.ip.yml`; aplicação interna 3000, porta pública 3001. `.env.production` separado, permissão 0600, sem alteração de credenciais, URL ou status da feira.
- Nenhuma configuração de DNS, domínio, HTTPS, Apache/Nginx ou de outros sistemas foi alterada neste deploy. HTTP/IP continua usando `SESSION_COOKIE_SECURE=false` temporariamente.

## Backup e preservação

Imagens construídas e testadas enquanto a versão anterior atendia. Antes da migration, somente a aplicação Feira Tech foi pausada para backup coordenado em:

```text
/home/ppereira/feira-tech/backups/20261116T161934Z-before-dabb41a/
```

Diretório 0700, arquivos privados: `database.dump` em formato custom, `database.list`, `storage.tgz`, `storage.list`, `.env.production`, `SHA256SUMS`, `fingerprints-before.json` e `fingerprints-after.json`. `pg_restore --list`, leitura do tar e validação dos checksums passaram. Backup local; não representa cópia externa ou ensaio completo de restauração.

Contagens e SHA-256 agregados de **15 tabelas** foram comparados enquanto o app estava parado: Admin, Settings, Collaborator, Product, ProductImage, EquipmentUnit, PurchaseRequest, PurchaseRequestItem, Sale, SaleSnapshot, SaleConversion, SaleDocument, SaleFinancialPlan, PaymentInstallment e PaymentReceiptEvent. As novas colunas `orderId` foram desconsideradas na comparação dos registros antigos. **Arquivos de verificação idênticos antes/depois da migration.** Nenhuma senha/hash individual ou dado pessoal foi impresso.

Script reutilizável de leitura: `deploy/verify-order-preservation.sql`.

## Migration

Aplicada **202611160010_order_purchase_terms**, preservando as nove migrations anteriores. Job terminou com código zero. Comparação do PostgreSQL de produção com o schema Prisma retornou código zero, sem drift. Nenhum seed, reset ou importação de localhost foi executado.

As imagens anteriores foram retidas como `feira-tech-prod-app:before-dabb41a` e `feira-tech-prod-migrate:before-dabb41a`, além da release antiga `317dc30`. Uma reversão deve considerar a migration já aplicada e eventuais pedidos convertidos no novo fluxo; não apagar tabelas, termos ou snapshots para reverter a interface.

## Testes da imagem Linux

Projeto exclusivo `feira-tech-deploycheck`, com PostgreSQL 17 real, rede interna e três volumes próprios, sem portas públicas. Usa as mesmas imagens app/migrate publicadas:

- **19 testes** da conversão integral, incluindo migration sem drift, quantidades, várias unidades do mesmo produto, snapshot imutável, termo único, pagamentos integral/parcelado, rateio de centavos, rollback de PDF/storage, expiração e autorização.
- Concorrência com **duas conexões PostgreSQL nativas**: somente um pedido vende as unidades disputadas; a outra operação recebe erro amigável. Sem vendas, snapshots ou documentos duplicados.
- Duplo clique simultâneo no mesmo pedido retorna as mesmas vendas e um único documento.
- Fluxo HTTP do pedido inteiro: formulário e conferência globais, confirmação por Server Action, documento acessível ao admin/comprador e bloqueado para anônimo/outro comprador.
- Regressão adicional: cadastro e login de colaborador, carrinho, solicitação sem baixa, fotografia, conversão anterior, venda, snapshot, unidade SOLD e integridade/autorização de PDF.

Todos passaram. Os recursos **somente do projeto descartável** foram removidos com seu próprio Compose; os volumes de produção permaneceram intactos.

## Verificação de produção e restart

Externamente: `/`, `/admin/login`, `/entrar`, `/cadastro` retornaram 200; `/admin/solicitacoes` sem sessão retornou 307 para login.

Sonda `deploy/order-production-probe.cjs`, executada como usuário não privilegiado, emitiu pelo helper existente uma sessão administrativa temporária de cinco minutos e a revogou em `finally`. Token permaneceu somente em memória. Não houve leitura ou redefinição da senha administrativa, criação de conferência, venda ou documento fictício na produção.

- Sete páginas administrativas autenticadas responderam sem erro ou exposição de hashes.
- Em um pedido aprovado real ainda sem vendas, o botão único e o formulário global com um campo de quantidade de parcelas foram confirmados por HTTP.
- Um termo histórico foi lido com autenticação, com tamanho e SHA-256 corretos; acesso anônimo bloqueado.
- Aplicação reiniciada e a mesma sonda executada novamente com sucesso: páginas, novo fluxo e PDF histórico permaneceram disponíveis.
- Acesso público confirmado depois do restart; app e banco permaneceram healthy. O PostgreSQL não foi reiniciado.

Não se afirma teste de login de produção com senha real nem revisão de cliques em navegador. O fluxo de gravação foi validado no banco isolado com a mesma imagem. O PDF multi-equipamentos também passou por inspeção visual das quatro páginas no desenvolvimento, conforme `CONVERSAO_PEDIDO.md`.

## Operação

```bash
cd ~/feira-tech/current
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.ip.yml ps -a
```

Logs privados em `~/feira-tech/`: `build-dabb41a.log`, `qa-start-dabb41a.log`, `orders-native-dabb41a.log`, `business-dabb41a.log`, `migrate-dabb41a.log`, `start-dabb41a.log`, `schema-dabb41a.log`, `production-dabb41a.log`, `restart-dabb41a.log`, `production-restart-dabb41a.log` e `qa-cleanup-dabb41a.log`.

No navegador, atualizar com Ctrl+F5. Abrir Solicitações → pedido aprovado ainda sem vendas → **Converter pedido inteiro em venda**. Conferir todas as unidades e informar o parcelamento uma única vez. Exemplo: R$ 534 em três parcelas de R$ 178; confirmar emite um termo contendo todos os equipamentos.
