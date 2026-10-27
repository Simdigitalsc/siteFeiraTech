# Feira Tech | Sim Digital

Etapas 1 e 2 da feira interna de equipamentos usados. Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Prisma 6.19.3 e PostgreSQL 17. O Prisma permanece fixado em uma versão estável.

## Escopo entregue

- Catálogo público com pesquisa, categorias, disponibilidade derivada de unidades `AVAILABLE` e detalhes da avaliação individual.
- Cadastro e login de colaboradores; login administrativo separado. Cookies, tokens e permissões independentes. Colaboradores inativos não entram e suas sessões deixam de autorizar acesso.
- Carrinho como **layout base protegido**, ainda sem inclusão de itens, finalização ou envio da solicitação.
- Dashboard com produtos cadastrados, unidades disponíveis, vendidas, produtos ativos esgotados e colaboradores ativos.
- CRUDs administrativos de produtos, unidades físicas, colaboradores e pessoas autorizadas: cadastro, consulta, edição, ativação/desativação e exclusão segura. Busca, filtros e paginação de 15 registros; confirmações para exclusão, desativação e redefinição de senha.
- Fotografias com upload múltiplo, miniaturas, descrição, escolha da principal, reordenação e remoção. Especificações do produto editadas por pares de característica/valor.
- Redefinição de senha separada e encerramento das sessões anteriores. Histórico do colaborador consulta solicitações existentes e estrutura de compras/documentos; não cria solicitações nem vendas.
- Schema, quatro migrations, seed fictício, Docker, armazenamento de imagens e armazenamento privado reservado para mais de um tipo de documento por venda. Vendas e configurações permanecem em consulta.
- Solicitações modeladas separadamente das vendas, por produto e sem movimentar unidades físicas. O envio pelo carrinho ainda não está implementado.
- Nenhuma emissão de PDF, WhatsApp API, gateway, ERP, reserva automática, e-mail ou notificação.

As referências visuais fornecidas estão em `docs/prototipoFigmaSiteFeira/` (nome real da pasta). Foram inspecionadas as nove imagens: landing page, categorias, catálogo, carrinho vazio, login administrativo, dashboard, produto e configurações. A identidade usa azul, fundo claro, cards arredondados e menu administrativo azul-escuro. Não havia captura de detalhes ou layout mobile; essas telas foram adaptadas aos mesmos componentes. As fotos do protótipo não foram extraídas dos screenshots: a base usa ilustração SVG própria e deixa os campos de imagens prontos para fotografias reais. A fonte usa Segoe UI/Arial local, sem baixar fontes no build.

## Estrutura

```text
src/
  app/
    (public)/                 # landing, categorias, detalhes e carrinho
    actions/auth.ts           # Server Actions de autenticação
    actions/admin.ts          # ações autenticadas dos CRUDs
    admin/
      login/
      (protected)/            # dashboard e menu administrativo
        colaboradores/[id]/   # histórico do colaborador
    entrar/                   # login do colaborador
    cadastro/
    globals.css
    layout.tsx
  components/admin/           # formulários, imagens, filtros e paginação
  lib/admin-service.ts        # regras transacionais de gravação e exclusão
  lib/admin-validation.ts     # schemas Zod e limites dos cadastros
  lib/image-storage.ts        # abstração de storage, implementação local e reprocessamento
  lib/                        # Prisma, autenticação e consultas
prisma/
  schema.prisma               # schema completo e fonte da modelagem
  migrations/
    202610270001_initial/     # SQL gerado por Prisma migrate diff
    202610270002_integrity/   # CHECKs, índice parcial e triggers PostgreSQL
    202610270003_requests_settings_identifiers/ # solicitações, identificadores opcionais e empresa
    202610270004_admin_cruds/  # categoria CELLPHONE e chaves de storage
  seed.ts
public/images/                # ilustração local de equipamentos
tests/                        # segurança e regras SQL
scripts/smoke.mjs             # verificações HTTP sem login
storage/                      # conteúdo privado ignorado pelo Git
docs/                         # referências e relatório de validação
```

O [schema Prisma completo](prisma/schema.prisma) é a referência integral das entidades e relacionamentos. Os modelos são `Admin`, `Collaborator`, `AuthorizedPerson`, `Product`, `ProductImage`, `EquipmentUnit`, `PurchaseRequest`, `PurchaseRequestItem`, `Sale`, `SaleSnapshot`, `SaleDocument`, `Settings`, `Session` e `AuthThrottle`.

## Modelagem e regras importantes

- `Product` descreve o modelo comercial; preço é `Decimal(12,2)`. Não existe campo manual de estoque. `EquipmentUnit` tem série e patrimônio opcionais, únicos quando preenchidos, e exige pelo menos um deles. A validação Zod normaliza texto vazio/espaços para `null`; uma constraint PostgreSQL também impede INSERT/UPDATE sem identificação ou com identificadores em branco. Cada unidade mantém conservação, acessórios, funcionamento, defeitos e status próprios. A interface exibe o patrimônio ou, na ausência dele, o número de série.
- Categorias internas: `MONITOR`, `DESKTOP`, `CELLPHONE`; rótulos: Monitor, Desktop e Celular. A quarta migration renomeia o enum `PHONE` existente, preservando produtos, e acrescenta `ProductImage.storageKey` opcional e único. Imagens legadas por URL continuam válidas. A primeira imagem em `position` é a principal.
- O formulário comum de unidade só permite `AVAILABLE` e `INACTIVE`; a gravação no servidor também valida isso. Unidades `SOLD`/`RESERVED` ficam em consulta e não podem ser editadas ou excluídas pelos CRUDs. Não existe venda/reserva automática nesta etapa.
- Consultas públicas consideram produtos ativos. A disponibilidade é a contagem de unidades `AVAILABLE` daquele produto; `SOLD`, `RESERVED` e `INACTIVE` não entram na contagem. Marcar uma unidade como vendida muda a próxima consulta automaticamente.
- `PurchaseRequest` representa a solicitação inicial do colaborador, com status `PENDING` (default), `APPROVED`, `REJECTED` ou `CANCELLED`. `PurchaseRequestItem` referencia **Product**, com quantidade inteira positiva e `unitPriceSnapshot` não negativo em `Decimal(12,2)`. Uma solicitação tem no máximo uma linha por produto; a quantidade agrega as unidades desejadas. Há índices por colaborador/data, status/data e produto. O preço capturado não depende de alterações futuras no preço do produto. Criar solicitação ou alterar seu status não cria `Sale`, não reserva e não baixa estoque; a unidade física será escolhida pela TI ao confirmar uma venda. A criação de solicitações pela interface ainda é uma etapa futura.
- `Sale` vincula colaborador e unidade exata. Referências de representante e testemunhas são opcionais em rascunhos; uma venda concluída exige as três pessoas, snapshot e unidade `SOLD`. A mesma pessoa não pode ser as duas testemunhas. Um índice parcial impede duas vendas concluídas da mesma unidade.
- `SaleSnapshot` é uma relação 1:1 com a venda e congela todos os campos pedidos, inclusive funcionamento, CPF do representante, valores, datas e condições de pagamento. Triggers bloqueiam UPDATE/DELETE do snapshot e alterações das referências/finanças da venda após congelamento. Atualizar cadastros não modifica o histórico congelado. O status da venda pode evoluir.
- No snapshot, série/patrimônio também aceitam `null`, preservando a ausência do identificador na origem, mas pelo menos um deve estar preenchido. A nova migration não altera snapshots antigos nem remove os triggers existentes.
- A futura finalização deve validar pessoas ativas, copiar os dados para o snapshot, atualizar a unidade para `SOLD` e concluir a venda na **mesma transação**. O trigger de consistência é validado no COMMIT. A operação de venda ainda não é exposta nesta etapa.
- `SaleDocument` suporta `PURCHASE_TERM` e `DELIVERY_RECEIPT`, vinculados à venda, com chave privada, nome, tipo MIME, tamanho e SHA-256. Documentos exigem snapshot. Não são gerados PDFs nem expostos links de download nesta etapa. O acesso futuro deverá passar por rota autenticada e validar propriedade/perfil.
- Para pagamento integral, usar saldo/quantidade/valor de parcelas iguais a zero e primeira parcela nula. Para parcelamento, saldo positivo até o total, quantidade/valor positivos e data obrigatória. A política de arredondamento financeiro será definida no fluxo posterior.
- Exclusão de cadastros vinculados a vendas é restringida; usar o campo `active` nos cadastros. Sessões usam FKs com exclusão em cascata.
- Produto com qualquer unidade ou solicitação não pode ser excluído. Colaborador com venda/solicitação, pessoa autorizada vinculada a venda/termo e unidade com histórico de venda também não podem ser excluídos. A interface oferece desativação e explica os bloqueios. Exclusões usam transação, travas de registro e FKs; arquivos de fotos são removidos somente após o commit.
- `Settings` separa `paymentInstructions` de `pickupInstructions` e inclui `companyName`, `companyDocument` opcional, `companyCity` e `companyState`. Os defaults do banco são Sim Digital, Florianópolis e SC. A interface lê o cadastro via `src/lib/settings.ts`; `src/lib/settings-defaults.ts` concentra o fallback quando o banco/cadastro estiver indisponível. Os testes mantêm esse fallback alinhado aos defaults SQL, sem valores da empresa espalhados pelos componentes. A consulta administrativa exibe os novos campos, ainda sem edição.

A terceira migration é incremental: mantém os índices únicos dos identificadores, permite `NULL`, cria as novas tabelas e acrescenta as configurações sem sobrescrever valores existentes. Em registros antigos de `Settings`, `paymentInstructions` começa vazio; `pickupInstructions` é preservado para revisão posterior. Unidades/snapshots antigos sem identificador válido devem ser revisados antes de aplicar a constraint; a migration recusa dados inválidos em vez de inventar identificação ou reescrever histórico imutável.

## Requisitos

- Node.js 22.12+ ou 24 LTS e npm.
- PostgreSQL acessível, local ou remoto. Alternativamente, Docker Engine/Desktop com Compose v2.
- No PowerShell com execução de scripts bloqueada, usar `npm.cmd` e `npx.cmd` em vez de `npm` e `npx`. Não é necessário alterar a política do Windows.

## Variáveis de ambiente

Copie `.env.example` para `.env` e substitua os valores indicados. O `.env` é ignorado pelo Git e excluído da imagem Docker. Foi preparado um `.env` local com valores exclusivamente fictícios para esta implementação; não o utilize em produção.

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | URL PostgreSQL para Prisma na execução local; exemplo `postgresql://usuario:senha@localhost:5432/feiratech?schema=public` |
| `POSTGRES_USER` | Usuário que o Compose cria no PostgreSQL |
| `POSTGRES_PASSWORD` | Senha do banco no Compose; alinhar com a URL local |
| `POSTGRES_DB` | Nome do banco no Compose |
| `APP_URL` | Endereço público esperado da aplicação, reservado para os fluxos posteriores |
| `SESSION_COOKIE_SECURE` | `false` somente para HTTP local; `true` em produção com HTTPS |
| `SEED_ADMIN_EMAIL` | E-mail fictício do administrador (`@example.test`) |
| `SEED_COLLABORATOR_EMAIL` | E-mail fictício do colaborador (`@example.test`) |
| `SEED_PASSWORD` | Senha de desenvolvimento, mínimo 12 caracteres; nunca enviada ao frontend |
| `DOCUMENT_STORAGE_PATH` | Diretório privado reservado para PDFs futuros; no container `/app/storage/documents` |
| `IMAGE_STORAGE_PATH` | Fotos públicas reprocessadas; default local `./storage/product-images`, no container `/app/storage/product-images` |

Senhas em URLs devem usar percent-encoding quando contiverem caracteres reservados. Para o Compose, pode-se gerar uma senha aleatória hexadecimal sem caracteres reservados. As credenciais PostgreSQL só são criadas automaticamente na **primeira inicialização** do volume; editar o `.env` depois não altera usuários já existentes.

Não é necessário `SESSION_SECRET`: a sessão é opaca, usa 32 bytes aleatórios e persiste apenas SHA-256 do token no banco.

## Executar com Node e PostgreSQL

```powershell
Copy-Item .env.example .env  # somente se ainda não tiver .env; configure antes de prosseguir
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:validate
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Acesse `http://localhost:3000`. O login administrativo está em `/admin/login`; o colaborador entra por `/entrar` e se cadastra por `/cadastro`. Para novos desenvolvimentos do banco, use `npm.cmd run db:dev -- --name nome_da_alteracao`. Para aplicar as migrations já versionadas, use `db:migrate` (não `db push`). O arquivo de integridade é indispensável, pois o schema Prisma isolado não representa os triggers.

Sem PostgreSQL, `npm.cmd run dev` ainda permite abrir a landing page e os formulários. O catálogo mostra indisponibilidade, login/cadastro não completam e não existe persistência simulada.

## Executar com Docker

Com Docker instalado, configure o `.env` e rode:

```powershell
# Banco para desenvolvimento com Node no host:
docker compose up -d db
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev

# Ou toda a aplicação em containers:
docker compose up -d --build
# Seed explicitamente opcional e somente em desenvolvimento:
docker compose --profile development run --rm seed
```

O serviço `migrate` aguarda a saúde do banco e aplica migrations antes de iniciar `app`. O seed não roda automaticamente. A URL dentro dos containers usa `db`, não `localhost`. Portas são publicadas apenas em `127.0.0.1`; para Linux, configure um proxy reverso HTTPS no host, `APP_URL` e cookie seguro. O usuário do container da aplicação não é root. Os volumes `postgres_data`, `product_images` e `sale_documents` preservam banco, fotos e documentos. Faça backup coordenado do banco e dos arquivos.

O serviço usa uma imagem de produção também ao testar Docker localmente. O `.env` local precisa ter `SESSION_COOKIE_SECURE=false` para HTTP local. Em produção, configure `true` e HTTPS. Não envie o `.env` ao Git. O seed rejeita `NODE_ENV=production`; o serviço opcional `seed` define desenvolvimento deliberadamente. Não use dados fictícios nem esse serviço no banco de produção. O provisionamento inicial de um administrador real deve ocorrer por procedimento controlado antes do deploy definitivo.

## Credenciais fictícias

Após **executar com sucesso o seed** no banco:

| Perfil | E-mail | Senha |
| --- | --- | --- |
| Administrador | `admin@example.test` (ou `SEED_ADMIN_EMAIL`) | valor de `SEED_PASSWORD` no `.env` |
| Colaborador ativo | `colaborador@example.test` (ou `SEED_COLLABORATOR_EMAIL`) | mesmo `SEED_PASSWORD` |
| Colaboradora ativa | `colaboradora2@example.test` | mesmo `SEED_PASSWORD` |
| Colaborador inativo | `inativo@example.test` | login recusado mesmo com senha correta |

No `.env` local preparado nesta sessão, `SEED_PASSWORD` foi definido como **`FeiraTech-Dev-2026!`**. Esse valor é apenas fictício; a execução do seed ainda depende do PostgreSQL. Em uma nova cópia do projeto, escolha outro valor no `.env`. O README não é uma fonte de credenciais em execução.

O seed cria 1 admin, 3 colaboradores, 3 pessoas autorizadas, 4 produtos, 10 unidades físicas (8 disponíveis e 2 inativas), configurações iniciais e 1 solicitação `PENDING` demonstrativa com 1 item e o preço atual do produto capturado. Há exemplos de unidades só com patrimônio, só com série e com ambos. Não cria vendas nem PDFs e a solicitação não altera estoque. CPFs são sintéticos com verificadores, telefones são placeholders e e-mails usam domínio de teste. O seed usa transação, upserts e busca por ambos os identificadores para preservar também unidades criadas pelo seed anterior. Não sobrescreve cadastros existentes, inclusive senhas/status/configurações: editar `SEED_PASSWORD` e rodar novamente não redefine a senha de uma conta já criada.

## Segurança e operação

Senhas são processadas por scrypt com salt individual de 16 bytes (`N=32768`, `r=8`, `p=1`), sem texto puro no banco. Validação Zod ocorre no servidor, normalizando e-mails, CPF e telefone. Não existe recuperação por e-mail nesta etapa.

Todas as Server Actions administrativas exigem administrador no servidor, e cada método público do serviço de gravação repete a autorização. Payloads são montados campo a campo, validados com Zod e não aceitam atributos extras. Edição do colaborador não recebe nem expõe hash/senha atual. Redefinição de senha e inativação revogam sessões; inativos não autenticam. Edições usam `updatedAt` para detectar formulários obsoletos e pedir recarregamento em vez de sobrescrever alterações de outro administrador.

### Armazenamento de imagens

O contrato `ImageStorage` permite substituir o armazenamento local por storage externo no futuro. Fotos não ficam no banco nem no diretório de PDFs. São aceitos até **8 arquivos JPG/PNG/WebP, com até 5 MB cada**; conteúdo e dimensões são validados por Sharp (até 25 milhões de pixels), e a saída é reencodada como WebP, sem metadados, com lado máximo de 1800 px. SVGs e arquivos inválidos não são aceitos. O servidor aceita corpo de ação de até 42 MB para comportar o conjunto; alinhe também o limite no proxy Linux.

Uploads recebem chave UUID, sem usar nomes ou caminhos do usuário, e são servidos por `GET /media/products/[key]`. Fotos são públicas como o catálogo. Arquivos novos são limpos se a gravação falhar; remoções/exclusões removem fotos antigas após confirmação do banco. Uma falha de limpeza gera aviso no log para manutenção; uma interrupção abrupta entre arquivo e transação pode deixar arquivo órfão, exigindo futura rotina de conciliação. O volume local precisa ter permissão de escrita para o usuário da aplicação. A camada atual foi preparada para desenvolvimento e deploy de instância única; storage compartilhado será necessário ao escalar para várias instâncias.

Cookies separados, HttpOnly, SameSite=Lax e prazo fixo de oito horas. Login rotaciona a sessão do respectivo cookie; logout revoga no banco. Cada acesso protegido revalida expiração, perfil e status ativo no banco. O layout e as consultas administrativas exigem admin no servidor; o carrinho exige colaborador. Uma sessão administrativa não autoriza o carrinho e uma sessão de colaborador não autoriza o painel.

O `src/proxy.ts` verifica as sessões antes do streaming das rotas protegidas; páginas e consultas revalidam permissões no servidor. Server Actions usam a verificação de origem do Next.js. Limite de oito tentativas por identidade/operação a cada 15 minutos é persistido e incrementado atomicamente no PostgreSQL. A proteção de borda por origem/IP poderá ser configurada no proxy Linux. A futura manutenção deve remover registros expirados de `Session` e `AuthThrottle`. Nunca registrar senhas ou tokens em logs.

O `package.json` fixa via `overrides` a dependência transitiva `deepmerge-ts` em 8.0.2 para corrigir [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) no carregamento da configuração Prisma. A API `deepmerge` utilizada foi preservada, e geração/validação/build foram repetidos com a correção.

## Validações

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run db:validate
npm.cmd run build
npm.cmd run test:smoke
npm.cmd run test:http
```

Os testes SQL usam **PGlite em memória exclusivamente como dependência de desenvolvimento**, aplicando os arquivos reais de migration e verificando constraints/triggers. Os testes de CRUD também usam o Prisma Client real via socket PostgreSQL isolado e storage temporário. Isso não altera o datasource da aplicação e não substitui o PostgreSQL do ambiente local/produção. Os testes não geram PDFs nem criam vendas no banco real.

`test:smoke` inicia o build de produção em `127.0.0.1:3100`, verifica páginas públicas e redirects administrativos/carrinho e encerra o servidor. Requer porta 3100 livre e build pronto. `test:http` exige o build, cria banco isolado em porta aleatória, aplica **as quatro migrations com Prisma migrate deploy**, executa o seed duas vezes, abre 18 páginas autenticadas e verifica bloqueio de visitante, colaborador, sessão inválida e admin inativo. Esse teste usa opções de conexão específicas do socket de teste, sem alterar `.env`, e encerra os processos e o banco ao terminar. Não é uma alternativa de banco para rodar a aplicação.

Consulte [docs/ETAPA1.md](docs/ETAPA1.md) para o histórico da base e [docs/ETAPA2.md](docs/ETAPA2.md) para rotas, arquivos, resultados, limitações e roteiro manual dos CRUDs. A aplicação das migrations no PostgreSQL persistente e o build da imagem Linux continuam pendentes no ambiente atual.

## Testar os CRUDs e encerrar a Etapa 2

Com PostgreSQL disponível e migrations/seed aplicados, abra `/admin/login`. Cadastre um produto, carregue duas fotos, defina a principal, adicione especificações e salve. Em **Gerenciar unidades**, cadastre uma unidade com apenas patrimônio e outra com apenas série. Alterne Disponível/Inativo e confira o estoque no catálogo público; com zero disponíveis, o produto permanece esgotado. Cadastre/edite um colaborador, confira CPF/e-mail duplicados, inative e teste o bloqueio de login, reative e redefina a senha. Cadastre/edite/desative uma pessoa autorizada, confira o histórico do colaborador e os bloqueios de exclusão. Use cadastros sem vínculos para testar exclusão confirmada.

Esta entrega termina na **Etapa 2** para revisão. Carrinho completo, solicitação funcional, WhatsApp, escolha de unidade para venda, registro de venda, baixa pela venda, PDFs, recibos, assinatura, pagamentos e ERP permanecem fora do escopo. Configurações também continuam somente para consulta nesta etapa.
