# Deploy das configurações editáveis e política de senha

29/10/2026. Publicação autorizada dos ajustes pendentes dos commits `9ea7b35` e `317dc30`.

## Release e infraestrutura

- Aplicação: `317dc308e2d2c637eff4721b23b7730ce7367f98`.
- Release ativa: `~/feira-tech/releases/317dc30`; link `~/feira-tech/current` e arquivo `CURRENT_RELEASE` atualizados.
- Imagem do app: `sha256:6bba4d07b05f013acbd86ed1c51f3f0b2d5ee2af72dee9c0b66c48c31717e0790`.
- Endereço preservado: `http://45.235.54.130:3001`, mapeamento `3001:3000`.
- Mesmo projeto `feira-tech-prod`, `.env.production` separado (0600) e volumes de banco, documentos e imagens.
- PostgreSQL sem porta pública; cookies temporariamente sem Secure conforme o modo HTTP autorizado. Hash, autenticação e revogação não foram modificados.
- App e PostgreSQL ficaram healthy, com restart `unless-stopped`; Nginx existente permaneceu válido e não foi reconfigurado.

Nenhuma migration nova era necessária. O job de migrations confirmou as nove migrations existentes aplicadas, sem pendências; a comparação com Prisma não detectou drift.

## Preparação, backup e preservação

As imagens foram construídas enquanto a versão anterior continuava atendendo. A extração inicialmente deixou arquivos de código restritos ao proprietário, impedindo o usuário não privilegiado dos testes de ler a suíte. As permissões dos arquivos **somente da release de código** foram corrigidas e as imagens reconstruídas; o `.env` e os dados ficam fora dessa pasta e permaneceram privados. As suítes funcionais foram executadas com o usuário não privilegiado da configuração de homologação.

Antes da troca, somente o app da Feira Tech foi pausado para backup consistente em:

```text
/home/ppereira/feira-tech/backups/20261029T112947Z-before-317dc30/
```

Conteúdo: dump custom do PostgreSQL, arquivo de documentos/imagens, cópia restrita do ambiente, listas de verificação, SHA-256 e contagens antes/depois. Diretório 0700 e arquivos privados. `pg_restore --list`, leitura do tar e checksums passaram. É backup local no servidor; não representa backup externo ou ensaio integral de restauração.

Também foram calculadas impressões SHA-256 dos registros administrativos e das configurações, sem imprimir hashes de senha ou valores privados. As impressões e as contagens de dez entidades permaneceram iguais após o job de migrations, antes da reabertura do app. Nenhuma senha, status da feira, configuração existente ou dado de negócio foi sobrescrito, importado do localhost ou semeado.

Volumes mantidos: `feira-tech-prod_postgres_data`, `feira-tech-prod_sale_documents` e `feira-tech-prod_product_images`. PostgreSQL continuou com o mesmo container. Imagens anteriores retidas nas tags `feira-tech-prod-app:before-317dc30` e `feira-tech-prod-migrate:before-317dc30`.

## Testes da imagem Linux

Projeto descartável `feira-tech-deploycheck`, PostgreSQL real, rede e volumes próprios, sem portas públicas:

- **16 testes administrativos**: política 8–128, criação, troca e reset com oito caracteres, confirmação, revogação, auditoria, concorrência e HTML das telas.
- **16 testes de configurações**: oito campos, primeira gravação sem Settings, permissões, persistência, ativação, fechamento, catálogo visível e bloqueio de novos pedidos.
- Fluxo adicional de colaborador, carrinho, solicitação sem baixa, conversão, venda, snapshot, unidade SOLD, fotografia e PDF privado: passou.

Os recursos descartáveis foram removidos ao final. Nenhum administrador, configuração ou venda fictícia foi criado na produção.

## Verificação em produção

Uma sessão administrativa temporária, limitada a cinco minutos, foi emitida pelo helper existente para verificações somente de leitura. Cookie guardado em arquivo privado fora da release, sem registro em log. A sessão e o arquivo foram removidos ao terminar; não foi necessário conhecer, redefinir ou divulgar a senha atual do usuário.

Confirmado por HTTP:

- Os oito campos da configuração e o switch Feira ativa estão presentes, sem readonly/disabled, com botão Salvar configurações.
- Criação de admin e troca própria renderizam senha/confirmação com minLength 8, maxLength 128 e o texto solicitado.
- Administração, perfil, produtos, solicitações, vendas, Dashboard de Vendas e Relatórios respondem com autenticação e sem hashes expostos.
- Sem sessão, as telas protegidas redirecionam ao login.
- Site e login público retornam 200 externamente; configurações e telas de senha retornam 307 sem autenticação.

Os testes de gravação e alteração de senha ocorreram no PostgreSQL isolado, usando a mesma imagem. Os valores reais de configuração e as senhas não foram alterados para teste. Não houve revisão visual interativa de navegador.

Logs privados em `~/feira-tech/`: `build-317dc30.log`, `admin-native-317dc30.log`, `settings-native-317dc30.log`, `business-317dc30.log`, `migrate-317dc30.log`, `start-317dc30.log`, `production-317dc30.log` e `schema-317dc30.log`.

## Acesso e operação

Atualizar o navegador com Ctrl+F5. Configurações: `/admin/configuracoes`; senha própria: avatar → Alterar senha. As credenciais de produção foram preservadas; as credenciais locais não foram importadas. Mudanças de configuração e do status da feira só são aplicadas ao clicar em Salvar configurações.

```bash
cd ~/feira-tech/current
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.ip.yml ps -a
```

Não usar `down -v`, seed ou reset na produção. A passagem futura para domínio/HTTPS continua documentada em [DEPLOY_IP.md](DEPLOY_IP.md).
