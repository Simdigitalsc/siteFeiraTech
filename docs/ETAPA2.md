# Etapa 2 — CRUDs administrativos

Registro histórico da Etapa 2 aprovada. O fluxo posterior de carrinho e solicitações está documentado em [ETAPA3.md](ETAPA3.md).

Entrega de 27/10/2026, baseada na Etapa 1 aprovada e nas capturas em `docs/prototipoFigmaSiteFeira/`. Mantida a identidade visual e adaptada a gestão às regras funcionais oficiais.

## Funcionalidades

- Dashboard: produtos cadastrados, unidades disponíveis, unidades vendidas, produtos ativos esgotados e colaboradores ativos, com tabela de produtos recentes.
- Produtos: listagem com imagem principal, nome/categoria/marca/modelo/preço, unidades disponíveis/totais, status e ações. Cadastro/edição, detalhes, ativação/desativação, exclusão segura e especificações por característica/valor.
- Imagens: até 8 JPG/PNG/WebP de 5 MB, seleção múltipla, miniaturas, descrição acessível, primeira imagem como principal, reordenação e remoção. Validação real de conteúdo, limite de dimensões, reprocessamento WebP e limpeza de arquivos após sucesso/erro. Armazenamento local substituível pela interface `ImageStorage`.
- Unidades: várias unidades por produto, cadastro/consulta/edição/exclusão segura, identificação por patrimônio OU série, conservação, funcionamento, acessórios, defeitos e status. Formulário e servidor aceitam apenas Disponível/Inativo. Vendidos/Reservados permanecem em consulta. Sem campo manual de estoque.
- Colaboradores: nome, CPF normalizado/único, e-mail lowercase/único, setor/telefone opcionais, status e senha inicial com hash. Edição não mostra nem recebe hash/senha atual. Redefinição separada, confirmada, com revogação de sessões; inativação também revoga sessões.
- Pessoas autorizadas: cadastro/consulta/edição, CPF único/normalizado, cargo/função e ativação/desativação. Sem papéis fixos de testemunha/representante.
- Histórico do colaborador: consulta de solicitações existentes (inclusive fixture do seed), compras, termos e recibos; nenhum fluxo de criação/finalização destes registros foi adicionado.
- Busca, filtros e paginação de 15 registros em todas as listagens de gestão; confirmação em ações destrutivas; feedback de sucesso/erro, estados de carregamento/vazio; tabelas com rolagem e formulários adaptáveis a telas menores.

## Rotas

| Área | Rotas |
| --- | --- |
| Produtos | `/admin/produtos`, `/admin/produtos/novo`, `/admin/produtos/[id]`, `/admin/produtos/[id]/editar` |
| Unidades | `/admin/produtos/[id]/unidades`, `/admin/produtos/[id]/unidades/nova`, `/admin/produtos/[id]/unidades/[unitId]`, `/admin/produtos/[id]/unidades/[unitId]/editar` |
| Colaboradores | `/admin/colaboradores`, `/admin/colaboradores/novo`, `/admin/colaboradores/[id]`, `/admin/colaboradores/[id]/editar`, `/admin/colaboradores/[id]/senha` |
| Pessoas autorizadas | `/admin/pessoas-autorizadas`, `/admin/pessoas-autorizadas/novo`, `/admin/pessoas-autorizadas/[id]`, `/admin/pessoas-autorizadas/[id]/editar` |
| Fotos públicas | `GET /media/products/[key]` |

Todas as páginas e ações administrativas exigem admin no servidor. A rota de fotos é pública e só aceita chaves de arquivos WebP geradas pelo storage. Documentos de venda continuam privados e sem rota de download nesta entrega.

## Principais arquivos

- `src/lib/admin-service.ts`: operações transacionais, autorização, concorrência, exclusões e integração de fotos.
- `src/lib/admin-validation.ts`: schemas Zod, enums amigáveis, parâmetros e limites.
- `src/lib/admin.ts`: consultas autenticadas, contagem de estoque, filtros e paginação.
- `src/lib/image-storage.ts`: `ImageStorage`, implementação local e validação/reprocessamento Sharp.
- `src/lib/admin-runtime.ts`: composição das dependências reais com `requireAdmin`.
- `src/lib/auth-credentials.ts`: validação de credenciais compartilhada com os testes; rejeita inativos.
- `src/app/actions/admin.ts`: Server Actions, campos permitidos, feedback e invalidação das consultas.
- `src/components/admin/forms.tsx`: formulários, imagens, confirmações e estados de envio.
- `src/components/admin/list-controls.tsx`: busca, filtros, paginação e avisos.
- `tests/admin.test.ts`: CRUDs via Prisma real contra PostgreSQL isolado e storage temporário.
- `tests/admin-http.integration.ts`: migrations/seed via Prisma e páginas HTTP com perfis separados.

## Banco e segurança

Migration **`202610270004_admin_cruds`** renomeia o enum `Category.PHONE` para `CELLPHONE` sem recriar produtos e acrescenta `ProductImage.storageKey` opcional/único. A seed e a interface foram atualizadas. As três migrations anteriores permanecem intactas. Não há armazenamento de binário de imagem no banco.

Permanecem `SaleSnapshot`, proteção append-only, múltiplos `SaleDocument`, `PURCHASE_TERM`, `DELIVERY_RECEIPT`, testemunhas selecionáveis por venda, autenticação separada, solicitações separadas de venda e estoque calculado por unidades `AVAILABLE`.

Gravações validam os campos individualmente, usam Zod e não aceitam mass assignment. Edições detectam `updatedAt` obsoleto. Exclusões usam transações, travas e FKs, e preferem desativação:

- Produto com unidades (inclusive vendidas) ou solicitações não pode ser excluído.
- Unidade vendida, reservada ou com qualquer histórico de venda não pode ser excluída; vendida/reservada também não pode ser editada pelo formulário comum.
- Colaborador com vendas/solicitações não pode ser excluído.
- Pessoa autorizada com vínculo como representante/testemunha em venda/termo não pode ser excluída.

## Ambiente e operação

Nova variável opcional: `IMAGE_STORAGE_PATH=./storage/product-images`. O Compose usa `/app/storage/product-images` e volume `product_images`; PDFs permanecem em volume separado. A imagem da aplicação prepara os diretórios com permissão para o usuário sem privilégios. Configuração do proxy precisa permitir uploads de até 42 MB por requisição (8 × 5 MB mais os campos).

Para executar no banco persistente:

```powershell
npm.cmd ci
npm.cmd run db:generate
docker compose up -d db # quando Docker estiver disponível
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Ou `docker compose up -d --build` para toda a aplicação, seguido do seed opcional de desenvolvimento conforme README. Não sobrescreva um `.env` existente ao copiar o exemplo.

Credenciais fictícias previstas no `.env` local, após o seed no banco persistente: `admin@example.test` e `colaborador@example.test`, senha `FeiraTech-Dev-2026!`. O seed preserva senhas já existentes; novas cópias usam os valores definidos pelo usuário no `.env`. Não existem credenciais reais no Git.

## Validações

| Check | Resultado |
| --- | --- |
| Prisma generate / validate | Passaram |
| Lint | Passou sem avisos |
| Typecheck | Passou |
| Build de produção | Passou |
| `npm.cmd test` | 30 testes passaram |
| `npm.cmd run test:http` | Passou: quatro migrations via Prisma, seed duas vezes e 18 páginas autenticadas |
| `npm.cmd run test:smoke` | Passou: páginas públicas e redirects administrativos/carrinho |
| Auditoria de produção | Zero vulnerabilidades reportadas |
| Migration no PostgreSQL persistente local | Tentada; sem serviço acessível em `localhost:5432` |
| Build/execução de containers | Não executado; Docker não está disponível |

O teste HTTP usa banco PostgreSQL em WebAssembly via socket, somente em memória, com portas aleatórias e parâmetros adequados à multiplexação desse ambiente. Ele executa os arquivos reais de migration pelo Prisma e a seed real duas vezes, confirma 4 produtos/10 unidades/8 disponíveis/1 solicitação, e encerra os processos e o banco no fim. Não altera `.env` nem o banco da aplicação.

Cobertura inclui criação/edição de produto; conteúdo/tamanho/quantidade e reordenação/remoção de imagens; concorrência de edição; criação/edição de unidade e identificação parcial; estoque/esgotamento; proibição de SOLD/RESERVED; CPF/e-mail duplicados; usuário inativo; redefinição com hash e revogação; pessoa autorizada; exclusões permitidas/bloqueadas; preservação das migrations/dados antigos; autorização de todos os métodos de gravação e bloqueio HTTP por perfil. As páginas são verificadas via HTTP, sem automatizar navegador/hidratação nem inspeção visual de screenshots.

## Roteiro manual

1. Entre em `/admin/login` como admin fictício.
2. Abra Produtos → Novo produto. Preencha o modelo, características e duas fotos. Salve, confira as fotos e edite para reordenar, remover e trocar a principal.
3. Abra Gerenciar unidades. Cadastre uma só com patrimônio e outra só com série. Tente salvar sem ambos para conferir validação. Alterne Disponível/Inativo e verifique catálogo, esgotamento e dashboard.
4. Tente excluir o produto com unidades: deve ser bloqueado com orientação para desativar. Exclua apenas cadastros de teste sem vínculo para validar a confirmação e a limpeza das fotos.
5. Cadastre um colaborador com CPF sintético válido e e-mail `@example.test`. Teste CPF/e-mail duplicados e edição. Inative, tente entrar como colaborador e confirme o bloqueio. Reative e redefina a senha, verificando a invalidação das sessões antigas.
6. Cadastre e edite uma pessoa autorizada; ative/desative. Não há seleção de testemunha fixa.
7. Abra o histórico do colaborador. Solicitações/compras/documentos podem estar vazios, além da solicitação demonstrativa criada pelo seed.
8. Revise os formulários e tabelas em desktop, tablet e celular com fotos reais.

## Limites e pendências

Aplicar migrations/seed no PostgreSQL persistente do ambiente e validar a imagem Linux quando Docker/PostgreSQL estiverem disponíveis. Teste manual com navegador e revisão visual responsiva ainda são necessários. Storage local está preparado para desenvolvimento/instância única; em múltiplas instâncias, trocar por storage compartilhado. Falhas/interrupções entre sistema de arquivos e banco podem gerar órfãos; avisos de limpeza ficam no log para conciliação operacional.

Não foram implementados carrinho completo, solicitação funcional, WhatsApp, seleção de unidade para venda, registro final de venda, baixa por venda, termos/recibos, assinatura digital, pagamento ou ERP. A Etapa 2 encerra aqui para revisão; Etapa 3 não foi iniciada.
