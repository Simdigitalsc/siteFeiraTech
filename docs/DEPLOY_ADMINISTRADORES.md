# Deploy da gestão de administradores

28/10/2026. Deploy solicitado após a implementação e validação da melhoria administrativa.

## Release e ambiente

- Commit de aplicação: `7c77c032541f99e209cfc09d29c8761dd9d7c600`.
- Release: `~/feira-tech/releases/7c77c03`; link ativo `~/feira-tech/current`; arquivo `~/feira-tech/CURRENT_RELEASE` registra o commit completo.
- Endereço mantido: `http://45.235.54.130:3001`.
- Projeto mantido: `feira-tech-prod`, usando `compose.production.yml` + `compose.ip.yml`.
- Mesmo `.env.production` externo à release, com permissão 0600; nenhuma senha ou variável operacional foi alterada.
- App em produção na porta interna 3000, publicada somente na porta 3001. PostgreSQL 17 sem porta pública. Sem domínio, HTTPS, Dev Tunnel ou novo proxy.
- `SESSION_COOKIE_SECURE=false` permanece conforme o modo HTTP temporário autorizado.

As imagens app/migrate foram construídas no Linux com a versão anterior ainda atendendo. A imagem publicada do app é `sha256:7d671ecc85393d200f5c243942758f48bc57b563efbdd520fc0d32b09b0633eb3`.

## Backup e atualização

Antes de modificar o banco, somente o app da Feira Tech foi pausado. O PostgreSQL e os outros sistemas continuaram ativos.

Backup coordenado em:

```text
/home/ppereira/feira-tech/backups/20261028T174149Z-before-7c77c03/
  database.dump              # pg_dump custom
  database.list              # TOC conferido por pg_restore --list
  storage.tgz                # documentos e imagens
  storage.list               # arquivo tar conferido
  .env.production            # cópia restrita; nunca versionada
  SHA256SUMS
  counts-before.json
  counts-after-migration.json
```

Diretório de backup com permissão 0700; arquivos privados. Os dois arquivos de backup passaram na conferência SHA-256. Trata-se de cópia local no servidor, sem alegação de backup externo ou ensaio completo de restauração.

A migration **`202610280009_admin_management`** foi aplicada com sucesso. As contagens de administradores, colaboradores, produtos, unidades, solicitações, vendas, snapshots, documentos e imagens foram comparadas antes/depois da migration, com o app pausado, e permaneceram idênticas. Não houve seed, reset, importação do banco local ou exclusão de volumes.

O app foi recriado com a nova imagem após a migration. O PostgreSQL manteve o mesmo container e volume. Volumes preservados:

- `feira-tech-prod_postgres_data`
- `feira-tech-prod_sale_documents`
- `feira-tech-prod_product_images`

Imagens anteriores foram retidas com as tags `feira-tech-prod-app:before-7c77c03` e `feira-tech-prod-migrate:before-7c77c03`. Eventual rollback exige avaliar compatibilidade do schema e preservar dados/auditoria; não desfazer a migration por reset nem executar `down -v` na produção.

## Verificações executadas

- Build real dos targets app/migrate no Linux: passou.
- **16 testes nativos** de gestão de administradores na imagem Linux e PostgreSQL real: passaram, incluindo concorrência com duas conexões, revogação, auditoria append-only e fluxos HTTP.
- Teste separado de cadastro de colaborador, carrinho, solicitação sem baixa, aprovação/conferência, confirmação de venda, snapshot, unidade SOLD, fotografia e PDF autorizado: passou na mesma imagem.
- Esses testes usaram projeto, banco, rede e volumes descartáveis próprios, sem portas públicas. Os recursos descartáveis foram removidos ao final. Não foram criados administradores ou vendas fictícios na produção.
- App e PostgreSQL de produção: running/healthy; job migrate encerrado com código zero.
- Nove migrations em produção; `migrate status` atualizado e `migrate diff` sem diferenças.
- Login com a credencial administrativa **existente no servidor**: passou. Senha não redefinida nem copiada do ambiente local.
- Lista/novo/detalhe/edição de administradores, Meu perfil e Alterar senha: responderam com autenticação. O fluxo de redefinir a própria conta redireciona à troca com senha atual.
- Dashboard, produtos, solicitações, vendas, Dashboard de Vendas e Relatórios continuaram respondendo com autenticação.
- Hashes e versão interna de credenciais ausentes no HTML/RSC verificado. Cookies mantêm HttpOnly e SameSite=Lax, sem Secure durante HTTP.
- Rotas novas sem sessão foram redirecionadas ao login. Logout foi executado e a sessão usada nessa verificação perdeu acesso.
- Verificação externa: login e assets JS/CSS retornaram 200; novas rotas protegidas retornaram 307 sem autenticação.
- Configuração do Nginx existente continuou válida; nenhum serviço de outro projeto foi reconfigurado.

Redirecionamentos de Server Components podem aparecer como 200 com marcador de redirecionamento durante streaming, ou como 307 antes do envio dos headers; o teste considera ambas as formas válidas do Next. Não foi realizada revisão visual interativa de navegador nem troca de senhas reais para teste.

Logs operacionais privados em `~/feira-tech/`: `build-7c77c03.log`, `admin-native-linux-7c77c03.log`, `business-check-linux-7c77c03.log`, `migrate-7c77c03.log`, `start-7c77c03.log`, `admin-production-check-7c77c03.log` e `schema-7c77c03.log`. Não contêm senhas ou tokens de sessão.

## Operação após o deploy

```bash
cd ~/feira-tech/current
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.ip.yml ps -a
```

No navegador, atualizar a página para carregar os assets da nova release. O menu Administradores e as opções do avatar já estão disponíveis. As credenciais locais de desenvolvimento não foram importadas: utilizar a conta de produção existente. O roteiro funcional está em [ADMINISTRADORES.md](ADMINISTRADORES.md); a futura passagem para domínio/HTTPS continua em [DEPLOY_IP.md](DEPLOY_IP.md).
