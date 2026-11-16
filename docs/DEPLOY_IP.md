# Deploy temporário por HTTP/IP

> **Situação atual — 12/11/2026:** acesso público reaberto por autorização do responsável em **http://45.235.54.130:3001**. Usar `compose.production.yml` + `compose.ip.yml`. O túnel deixou de ser necessário. O período privado de 09/11 a 12/11 está registrado em [ACESSO_PRIVADO.md](ACESSO_PRIVADO.md).

Na reabertura, foi preservada a imagem `317dc30`, o mesmo container PostgreSQL e os volumes existentes. Somente o app foi recriado com `--no-deps --no-build`; nenhuma migration, seed, senha ou regra de negócio foi alterada. `.env.production` foi copiado para `.env.before-public-20261112-*` antes da mudança de `APP_URL`. As rotas `/`, `/admin/login`, `/entrar` e `/cadastro` responderam 200 externamente; `/admin/produtos` sem autenticação respondeu 307. Não foi realizado login com a senha real nesta operação. HTTP/IP ainda usa `SESSION_COOKIE_SECURE=false`; domínio e HTTPS continuam pendentes.

28/10/2026. Endereço solicitado: **http://45.235.54.130:3001**. Este modo substitui o acesso por túnel. Não usa Dev Tunnel, domínio, certificado ou proxy público novo. A aplicação continua em produção Docker na porta interna 3000.

## Configuração aplicada

- `compose.production.yml` + `compose.ip.yml`, projeto existente `feira-tech-prod`.
- Mapeamento exclusivo da aplicação: `3001:3000`. O antigo binding de loopback 3140 foi removido ao recriar o app.
- `APP_URL=http://45.235.54.130:3001` no arquivo separado `~/feira-tech/.env.production` (0600).
- `SESSION_COOKIE_SECURE=false` temporário, imposto também pelo override HTTP. Cookies continuam HttpOnly e SameSite=Lax. Este modo transmite tráfego por HTTP e deve ser substituído por HTTPS quando houver domínio.
- PostgreSQL 17 na rede interna, sem porta publicada no host. Volumes existentes `feira-tech-prod_postgres_data`, `feira-tech-prod_sale_documents` e `feira-tech-prod_product_images` preservados.
- Healthchecks existentes; restart `unless-stopped` em app/banco. Migrations pelo serviço `migrate`, antes do app. Nenhuma migration ou regra de negócio foi modificada.
- Backup do arquivo de ambiente anterior salvo como `.env.before-ip-*`, com permissões preservadas; segredo do banco não foi alterado nem reproduzido na documentação.

A publicação inicial usou `~/feira-tech/releases/8a9ac48`, seguida de `7c77c03`. A release ativa agora é `~/feira-tech/releases/317dc30`, acessível pelo link `~/feira-tech/current`. Usar sempre a release ativa para operação/build, evitando reconstruir uma versão antiga por engano. O histórico mais recente está em [DEPLOY_CONFIGURACOES_SENHAS.md](DEPLOY_CONFIGURACOES_SENHAS.md).

O servidor usa NAT, com IP interno `172.17.1.2`. A verificação de fora da rede alcançou a Feira Tech em `45.235.54.130:3001`, portanto o caminho de entrada dessa porta já estava funcional. O UFW estava inativo; não foi habilitado nem reconfigurado globalmente, para preservar os outros sistemas. Não foram abertas outras portas, alteradas regras do roteador ou exposto o banco. Nginx e sistemas existentes não foram reconfigurados.

## Operação

```bash
cd ~/feira-tech/current
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.ip.yml config --quiet
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.ip.yml up -d db migrate app
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.ip.yml ps -a
```

Usar sempre esses dois arquivos, sem `compose.tunnel.yml`. Não executar `down -v`, reset, seed ou `migrate dev` no projeto de produção. Em atualizações da aplicação, fazer backup coordenado do banco e arquivos, construir as imagens e executar as migrations versionadas conforme [DEPLOY.md](DEPLOY.md). O login administrativo existente foi preservado; sua senha não foi alterada nem publicada.

## Homologação dos fluxos

Resultados desta publicação:

| Verificação | Resultado |
| --- | --- |
| HTTP público, verificado de fora do servidor | `/`, `/entrar`, `/cadastro`, `/admin/login`: 200 |
| Proteções no IP público | Carrinho, Minha Conta, admin e vendas sem sessão: 307 para login |
| Conta administrativa existente | Login real e nove páginas administrativas passaram antes e após restart |
| Cookies em HTTP | Secure ausente, HttpOnly e SameSite=Lax preservados |
| PostgreSQL de produção | Oito migrations; status atualizado; comparação com schema sem drift |
| Cadastro e login de colaboradores | Passaram por Server Actions na imagem de produção em ambiente descartável |
| Carrinho e solicitação | Inclusão HTTP e solicitação passaram; estoque continuou com duas unidades disponíveis antes da venda |
| Venda | Uma Sale, um SaleSnapshot, um SaleDocument e exatamente uma unidade SOLD |
| PDF privado | Bytes `%PDF-` e SHA-256 corretos; admin e comprador: 200; outro colaborador e anônimo: 404 |
| Fotografias | Reprocessamento pelo driver existente, gravação e entrega HTTP passaram |
| Restart do ambiente descartável | Venda, snapshot, fotografia, PDF e permissões permaneceram válidos |
| Restart de produção | Conta/login e marcadores dos volumes persistiram; marcadores removidos; IP voltou a responder 200 |
| Código operacional | Lint, typecheck e configuração dos arquivos Compose passaram |

Os testes ponta a ponta foram executados por HTTP e pelos serviços existentes; não se afirma revisão visual ou teste de cliques em navegador. Não foram criadas vendas fictícias no banco de produção. As credenciais reais não foram enviadas pelo teste externo de smoke nem gravadas no repositório.

O projeto descartável `feira-tech-deploycheck` usa as **mesmas imagens Docker** do app e migrations de produção, PostgreSQL 17 real e volumes/rede próprios. Não publica portas. `scripts/deploy-check.ts` recusa qualquer banco cujo nome e usuário não sejam os exclusivos da homologação. Não utiliza PGlite, SQLite nem o seed demonstrativo. Dados sintéticos de venda e documentos permanecem exclusivamente nesse banco de teste.

Após concluir a verificação de restart, os containers, a rede e os três volumes **desse projeto descartável** foram removidos. Os recursos de `feira-tech-prod` permaneceram ativos e saudáveis; Nginx continuou com configuração válida. Os relatórios de teste foram mantidos em `~/feira-tech/deploycheck*.log`, sem segredos.

O teste inicializa um produto, duas unidades, duas pessoas autorizadas e uma imagem reprocessada pelo driver existente. Executa cadastro/login/carrinho e confirmação de venda pelas Server Actions existentes via HTTP; cria a solicitação, aprova e prepara a conferência pelos serviços existentes, pois esses formulários incluem lógica de cliente. Verifica as páginas, banco, snapshot, baixa de estoque, bytes/hash do PDF e permissões. Não representa um teste de cliques ou revisão visual de navegador.

Para repetir no servidor, com as imagens de produção já construídas e um segredo aleatório **exclusivo** em `.env.deploycheck` (0600):

```bash
sudo docker compose --env-file "$HOME/feira-tech/.env.deploycheck" \
  -f compose.deploycheck.yml run --rm --interactive=false -T check
# Depois do primeiro teste, reiniciar somente o projeto descartável:
sudo docker compose --env-file "$HOME/feira-tech/.env.deploycheck" \
  -f compose.deploycheck.yml restart db app
sudo docker compose --env-file "$HOME/feira-tech/.env.deploycheck" \
  -f compose.deploycheck.yml run --rm --interactive=false -T --no-deps check \
  node node_modules/tsx/dist/cli.mjs scripts/deploy-check.ts --verify
```

O arquivo do segredo contém `DEPLOYCHECK_PASSWORD=` seguido de pelo menos 32 caracteres aleatórios em formato hexadecimal. O teste inicial exige banco vazio; use `--verify` quando os fixtures já existirem. Para encerrar, `docker compose --env-file ... -f compose.deploycheck.yml down -v` remove **somente** os recursos descartáveis desse projeto: nunca trocar por `compose.production.yml` nesse comando.

## Migração futura para domínio + HTTPS

Não reinstalar aplicação nem banco. Manter projeto `feira-tech-prod`, credenciais e volumes; fazer backup coordenado antes da mudança.

1. Definir domínio/DNS e verificar o reverse proxy existente. A porta 80 já pertence ao Nginx de outros sistemas; não ativar o Caddy sobre as mesmas portas sem planejar essa integração.
2. Preparar um override `compose.https.yml`, baseado no override HTTP, com `ports: ["127.0.0.1:3001:3000"]` e `SESSION_COOKIE_SECURE: "true"`. Continuar mantendo o proxy Caddy desativado por perfil caso o HTTPS seja terminado no Nginx existente. Não combinar os dois overrides, para não acumular bindings.
3. Alterar o mesmo `.env.production`: `APP_URL=https://DOMINIO`, `APP_DOMAIN=DOMINIO`, `SESSION_COOKIE_SECURE=true`. Não alterar `POSTGRES_PASSWORD`, o nome do projeto ou os volumes.
4. Configurar certificado HTTPS e um virtual host dedicado no proxy existente, encaminhando para `http://127.0.0.1:3001`. Preservar Host e encaminhar `X-Forwarded-Host`, `X-Forwarded-Proto` e `X-Forwarded-For`. Permitir upload de 42 MB no proxy, mantendo o limite já existente da aplicação.
5. Validar a configuração do proxy antes de recarregá-lo. Recriar somente o app com `compose.production.yml` + `compose.https.yml`, sem remover volumes. Confirmar login, cookies Secure, fotos e PDFs no domínio HTTPS.
6. Remover eventual encaminhamento externo da porta 3001 no roteador/firewall, preservando os acessos dos outros projetos. O binding do app já ficará restrito ao loopback nesse modo. Verificar externamente que HTTP/IP não continua expondo a aplicação.

Nenhuma configuração de domínio ou HTTPS foi executada nesta publicação por IP.
