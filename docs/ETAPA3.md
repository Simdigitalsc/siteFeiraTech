# Etapa 3 — Experiência do colaborador e solicitações

Entrega de 27/10/2026, preservando a base aprovada da Etapa 2 e as referências visuais em `docs/prototipoFigmaSiteFeira/`.

## Implementação

- Landing com header, hero, categorias, catálogo, como funciona, rodapé e contador autenticado do carrinho. Busca por nome/marca/modelo, categoria, disponibilidade e ordenação por menor/maior preço.
- Publicação explícita no cadastro administrativo. O catálogo e os detalhes só aceitam produtos ativos, publicados e válidos. Novos produtos começam em rascunho; a migration publica os produtos antigos que já eram ativos e válidos. Cards mostram imagem, nome, marca/modelo, categoria, preço, disponibilidade, detalhes e inclusão no carrinho. Com 1–2 unidades: Últimas unidades; com zero: Esgotado e inclusão bloqueada.
- Detalhes em `/produtos/[id]`, galeria com miniaturas, descrição, especificações, quantidade e aviso de usados. `/equipamentos/[id]` redireciona permanentemente para o endereço atual. Não há consulta/exibição pública de patrimônio, série, ID de unidade ou defeito genérico inventado.
- Cadastro com confirmação da senha validada no servidor; login conserva retorno por lista fechada de rotas seguras. Visitantes não podem acessar carrinho, conferência, conta ou detalhes privados.
- Carrinho no PostgreSQL, por colaborador, com inclusão, incremento/decremento, ajuste ao estoque alterado, remoção e limpeza. Preço, subtotal, total e disponibilidade vêm do servidor. O mesmo colaborador conserva o carrinho entre sessões; outro colaborador tem carrinho isolado. Limites operacionais: até 50 produtos e 999 unidades por item, sempre limitadas ao estoque real.
- Conferência com nome, CPF mascarado, setor, itens, quantidades e valores atuais. Aviso explícito de que envio não garante reserva. Preço, publicação, estoque e usuário ativo são revalidados no envio. Nenhum item é criado parcialmente em caso de erro.
- Solicitação com código sequencial único `FT-000123`, status PENDING e preços capturados exclusivamente do banco. Token de conferência de 15 minutos e chave de idempotência evitam repetição do envio; mudança de preço ou carrinho exige nova conferência. A transação usa isolamento serializável, travas do carrinho e retentativas limitadas em conflitos.
- Após commit, esvazia o carrinho e tenta abrir o WhatsApp com mensagem pronta. Confirmação mantém link normal se o popup for bloqueado. O link usa exclusivamente `Settings.itWhatsapp`, protocolo HTTPS e domínio `wa.me`. Sem número válido, a solicitação continua salva e o usuário recebe orientação de contato interno. CPF e identificadores físicos não entram na mensagem. Uma falha ao montar o link depois do commit não desfaz nem apresenta como falha uma solicitação salva.
- Minha conta com perfil, CPF mascarado, solicitações e detalhes de itens/valores capturados. A consulta filtra pelo colaborador autenticado; IDs de terceiros não retornam dados.
- Admin → Solicitações: busca por código/colaborador, filtro de status, paginação, detalhes e alteração entre PENDING, APPROVED, REJECTED e CANCELLED. Aprovação não converte em venda nem reserva. Configurações permite editar apenas o número de WhatsApp necessário a este fluxo; outros dados gerais permanecem em consulta.

## Rotas e arquivos

| Rota | Finalidade |
| --- | --- |
| `/produtos/[id]` | Detalhes públicos e galeria |
| `/carrinho` | Carrinho autenticado |
| `/carrinho/conferir` | Conferência e envio |
| `/minha-conta` | Perfil e histórico próprio |
| `/minha-conta/solicitacoes/[id]` | Confirmação/detalhes e link de WhatsApp |
| `/admin/solicitacoes` | Listagem administrativa |
| `/admin/solicitacoes/[id]` | Detalhes e status |
| `/admin/configuracoes` | Número da TI para o WhatsApp |

Arquivos principais:

- `src/lib/purchase-service.ts`: carrinho, conferência, criação atômica, histórico e isolamento.
- `src/lib/purchase-runtime.ts`: composição do serviço com autenticação real.
- `src/lib/admin-requests.ts` e `admin-requests-runtime.ts`: consultas e status administrativos.
- `src/lib/request-utils.ts`: filtros, disponibilidade, máscara, código amigável e mensagem `wa.me`.
- `src/lib/catalog.ts`: seleção explícita sem identificadores físicos ou chaves internas de storage.
- `src/app/actions/purchase.ts`: ações autenticadas, revalidação e retorno pós-commit.
- `src/app/actions/request-admin.ts`: status e telefone da TI, protegidos por admin.
- `src/components/purchase-controls.tsx`: inclusão, quantidades, remoção, limpeza e envio.
- `src/components/product-gallery.tsx`: galeria pública.
- `src/components/request-admin-controls.tsx`: formulários administrativos restritos ao escopo.
- `tests/purchase.test.ts`: regras de carrinho, preço, estoque, idempotência, isolamento, WhatsApp e status.

## Banco

Migration **`202610270005_collaborator_requests`**:

- `Product.published`, validação de dados para publicação e índice por ativo/publicado/categoria.
- `Cart` com colaborador único, revisão, token/hash de conferência, validade e itens.
- `CartItem` com produto, quantidade positiva, chave composta e índices/FKs.
- `PurchaseRequest.number` sequencial único, preenchido também nos registros existentes, e `submissionKey` opcional/única.

As quatro migrations anteriores não foram editadas. Permanecem separação Product/EquipmentUnit, PurchaseRequest/Sale, testemunhas por venda, snapshots imutáveis, múltiplos documentos e autenticação separada. Os serviços desta etapa não escrevem em EquipmentUnit, Sale, SaleSnapshot ou SaleDocument.

O seed continua idempotente: 1 admin, 3 colaboradores, 3 pessoas autorizadas, 4 produtos agora publicados, 10 unidades (8 disponíveis e 2 inativas), configurações e 1 solicitação demonstrativa. Produtos e configurações existentes não são sobrescritos. Nenhum telefone real ou inventado da TI foi inserido; configure-o no painel. Não há novas variáveis de ambiente nesta etapa.

## Fluxo e segurança

1. Visitante explora catálogo/detalhes sem autenticação. Dados de unidades físicas permanecem restritos ao admin.
2. Incluir exige sessão de colaborador. O retorno de login/cadastro é validado por lista fechada; a inclusão é confirmada novamente no produto após o login.
3. CartItem recebe somente produto/quantidade. Campos de preço do cliente não são utilizados; payloads dos serviços são estritos.
4. Conferência busca preços atuais, valida estoque/publicação e guarda hash da revisão. CPF é mascarado na interface; confirmação não recebe CPF nem preços como fonte de verdade.
5. Envio revalida, cria PurchaseRequest/itens com Decimal do banco e limpa o carrinho na mesma transação. Erro mantém o carrinho para ajuste; repetição do token devolve a mesma solicitação.
6. O navegador só recebe o link de WhatsApp depois do commit. A mensagem é um rascunho e depende de confirmação no WhatsApp; não é notificação automática.
7. Conta/detalhes filtram `collaboratorId` obtido da sessão. Admin consulta todos apenas com sua própria autenticação. Inativo não finaliza. Mudança de status não escreve em unidades nem vendas.

Estoque pode mudar após a solicitação; esta etapa não faz reserva. Solicitação aprovada continua sendo apenas solicitação. A numeração pode conter lacunas por transações revertidas, como é normal em sequências PostgreSQL; permanece única.

## Validações

| Check | Resultado |
| --- | --- |
| Prisma generate / validate | Passaram |
| Migrations via Prisma no banco isolado | Cinco migrations aplicadas |
| Seed no banco isolado | Executado duas vezes, sem duplicação |
| Drift entre schema e banco de teste | Nenhuma diferença encontrada |
| Lint | Sem erros/avisos |
| Typecheck | Passou |
| Build de produção | Passou |
| `npm.cmd test` | 42 testes passaram |
| `npm.cmd run test:http` | Passou: 20 páginas administrativas, catálogo público, carrinho, conferência, conta e isolamento |
| `npm.cmd run test:smoke` | Páginas públicas e redirects de login por perfil/rota |
| Migrations no PostgreSQL persistente local | Tentadas; serviço não disponível em localhost:5432 |
| Containers Linux | Não executados: Docker indisponível |

Houve um erro local `EPERM` ao limpar um diretório gerado em `.next/static`, marcado como somente leitura dentro da pasta OneDrive. O caminho foi verificado e somente esse artefato de build foi removido; o build foi repetido e passou. Nenhum arquivo de código ou dado de aplicação foi removido nessa correção.

Os testes utilizam PostgreSQL em WebAssembly via PGlite/socket **somente em memória para testes**, com Prisma Client/CLI reais, sem alterar `.env` nem substituir PostgreSQL na aplicação. Cobrem acesso público, confirmação de senha, filtros/badges, obrigatoriedade de login, alteração/remoção/limpeza do carrinho, excesso de estoque, estoque/preço alterados depois da conferência, tentativa de manipular preço, criação atômica, valor capturado, ausência de reserva/venda/documentos, isolamento por colaborador, link/encoding/mascaramento, inativo, feira fechada, conferência expirada, reenvio simultâneo, listagem e status administrativos. A revisão de segurança também verificou a ausência de identificadores físicos nas consultas/respostas públicas e a preservação dos triggers antigos.

## Como validar manualmente

1. Disponibilize PostgreSQL e configure `.env`. Execute `npm.cmd ci`, `npm.cmd run db:generate`, `npm.cmd run db:migrate`, `npm.cmd run db:seed` e `npm.cmd run dev`. Com Docker instalado, o README contém a alternativa em containers.
2. Como admin (`admin@example.test`, senha fictícia local `FeiraTech-Dev-2026!`, após seed), abra Configurações e informe o número real autorizado da TI com país e DDD. Confira produtos ativos/publicados e unidades disponíveis.
3. Sem login, teste pesquisa, categorias, preço e galeria. Não devem aparecer patrimônio/série. Adicionar ou abrir carrinho deve pedir login/cadastro; senhas de confirmação divergentes devem ser recusadas.
4. Entre como `colaborador@example.test` com a mesma senha fictícia ou cadastre outra pessoa. Adicione itens e confira o contador. Aumente/diminua, remova e esvazie; quantidade acima do estoque deve ser recusada.
5. Abra Finalizar solicitação. Confira CPF mascarado, dados, quantidades, valores e aviso de não reserva. Envie; confira código `FT-…`, confirmação e WhatsApp somente depois de salvo. Se o popup não abrir, use o link da confirmação. Não confirme envio a um número que não pertença à TI.
6. Volte a Minha conta e abra solicitações antigas. Alterar o preço do produto no admin não pode alterar o preço capturado do item. Outro colaborador não pode abrir a solicitação por ID.
7. Como admin, abra Solicitações, filtre e altere status. Estoque disponível, unidades e vendas devem permanecer iguais. Repetir envio não deve duplicar a solicitação.
8. Para simular estoque/preço alterado, abra a conferência e mude disponibilidade/preço no admin em outra sessão. O envio deve falhar sem criar parcialmente; volte ao carrinho, ajuste e confira novamente.
9. Revise navegação e layout em desktop, tablet e celular. Os testes automatizados usam serviços/HTTP e não substituem inspeção visual ou validação da hidratação em navegador real.

## Pendências e limite da etapa

Aplicar as migrations/seed ao PostgreSQL persistente quando estiver disponível; construir/validar a imagem Linux com Docker; validar visualmente em navegador e confirmar o comportamento de abertura do WhatsApp no dispositivo real. O número da TI precisa ser configurado; sem ele, o sistema preserva a solicitação e informa a ausência do link.

Não há venda funcional, escolha de unidade para venda, mudança para SOLD, PDF de termo/recibo, assinatura, pagamento, ERP, WhatsApp API ou reserva automática. A Etapa 3 encerra para revisão; a Etapa 4 não foi iniciada.
