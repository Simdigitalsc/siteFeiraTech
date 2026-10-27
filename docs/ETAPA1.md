# Entrega da Etapa 1 — 27/10/2026

## Implementação

Repositório inicialmente vazio, sem commits. Referência visual: nove PNGs em `docs/prototipoFigmaSiteFeira/`, preservados no projeto. Código próprio, sem copiar implementação do Figma. A referência funcional são as especificações originais e as atualizações do último anexo.

Entregues Next.js/React/TypeScript/Tailwind, schema Prisma completo, duas migrations PostgreSQL, seed fictício idempotente, cadastro/login do colaborador, login administrativo, sessões seguras separadas, proteção antes do carregamento e nas consultas, catálogo público, categorias, detalhes das unidades, carrinho autenticado como estrutura base e seis seções administrativas de consulta.

Incluídos Dockerfile em múltiplos estágios, Compose com PostgreSQL e migrations antes da aplicação, volume privado para documentos, `.env.example`, `.env` local ignorado pelo Git e README operacional. Fotografias reais não foram fornecidas como ativos separados: foi usada uma ilustração própria como placeholder, identificada no seed.

## Arquivos principais

- [Schema Prisma completo](../prisma/schema.prisma): entidades, campos, enums e relacionamentos na íntegra.
- [Migration inicial](../prisma/migrations/202610270001_initial/migration.sql): gerada do schema com Prisma migrate diff.
- [Integridade PostgreSQL](../prisma/migrations/202610270002_integrity/migration.sql): constraints, índice parcial e triggers.
- [Seed](../prisma/seed.ts): dados sintéticos, sem pessoas reais.
- [Autenticação](../src/lib/auth.ts), [ações](../src/app/actions/auth.ts) e [proxy](../src/proxy.ts).
- [Estilos e responsividade](../src/app/globals.css).
- [Variáveis de ambiente](../.env.example), [Dockerfile](../Dockerfile) e [Compose](../docker-compose.yml).
- [README](../README.md): estrutura de pastas, regras de dados, comandos, segurança e limites.

## Validações realizadas

| Check | Resultado |
| --- | --- |
| Instalação npm e lockfile | Concluída |
| `npm.cmd run db:generate` | Passou, cliente Prisma 6.19.3 gerado |
| `npm.cmd run db:validate` | Passou |
| `npm.cmd run lint` | Passou sem erros ou avisos |
| `npm.cmd run typecheck` | Passou |
| `npm.cmd run build` | Passou, build de produção com proxy e rotas |
| `npm.cmd test` | 13 testes passaram |
| `npm.cmd run test:smoke` | Passou: 4 páginas públicas, 7 rotas administrativas protegidas e carrinho |
| `npm.cmd audit --omit=dev` | Zero vulnerabilidades reportadas após correção transitiva |
| Proteção de arquivos | `.env`, `node_modules` e `.next` confirmados como ignorados |
| `npm.cmd run db:migrate` | Tentado; bloqueado pela ausência de PostgreSQL em localhost:5432 |
| `npm.cmd run db:seed` | Tentado; bloqueado pela ausência de PostgreSQL em localhost:5432 |
| Build/execução Docker | Não executado: Docker não está disponível no ambiente |
| QA visual em navegador | Referências inspecionadas; layout não validado por navegador automatizado nesta entrega |

Os testes aplicaram **os dois arquivos reais de migration** em PGlite (PostgreSQL em WebAssembly, somente em memória e somente nos testes). Foram verificadas unicidade de e-mail/CPF, separação de donos de sessões, valores financeiros, testemunhas distintas, exigência de snapshot/unidade SOLD, atualização do estoque derivado, imutabilidade do snapshot após alterações de cadastros, congelamento das referências e finanças da venda, impossibilidade de duplicar venda concluída de uma unidade e múltiplos documentos com snapshot obrigatório. Também foram testados hash/verificação de senha, normalização/validação de cadastro e bloqueio de redirects externos.

Isso valida o SQL e o comportamento das regras, mas **não significa que migrations/seed tenham sido aplicados ao banco da aplicação**. O datasource continua PostgreSQL; nenhum fallback SQLite ou PGlite foi implementado na aplicação.

## Credenciais de desenvolvimento previstas

O `.env` local está preparado para `admin@example.test` e `colaborador@example.test`, ambos com a senha fictícia `FeiraTech-Dev-2026!`. As contas **ainda não foram criadas**, pois o seed depende de PostgreSQL. Há também `colaboradora2@example.test` e `inativo@example.test` (login recusado). O seed lê os valores do ambiente e nunca entrega a senha ao frontend. As instruções para novas cópias estão no README.

## O que falta executar no ambiente completo

1. Instalar Docker com Compose ou disponibilizar PostgreSQL e ajustar `.env`.
2. Rodar `docker compose up -d db` (quando Docker estiver disponível).
3. Rodar `npm.cmd run db:migrate` e `npm.cmd run db:seed`.
4. Rodar `npm.cmd run dev` e conferir login admin, login colaborador, recusa de inativo, cadastro, logout e segregação de perfis com persistência real.
5. Construir a imagem Linux com `docker compose up -d --build` e validar volumes/migrations no container.
6. Conferir visualmente em desktop/mobile e cadastrar fotografias reais antes da publicação definitiva.

## Limite desta entrega

Carrinho ainda não adiciona itens nem finaliza solicitações. Admin possui consultas e navegação base; não há formulários completos de CRUD, registro de venda ou edição de configurações. Snapshots e documentos estão modelados e protegidos no banco, mas a emissão dos termos e recibos ainda não está disponível. Não há WhatsApp API, pagamentos, ERP, reservas automáticas, e-mails ou notificações.

Após revisão desta base, os próximos desenvolvimentos recomendados são os CRUDs e gestão individual de unidades, o carrinho autenticado e a solicitação. Venda transacional e emissão dos PDFs exigirão etapa própria e o modelo do documento. Nenhuma dessas funcionalidades foi iniciada nesta entrega.
