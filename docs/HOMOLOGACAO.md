# Homologação técnica — Etapas 1 a 4

Data: **28/10/2026** (America/Sao_Paulo). Base: commit `c78af13`.

> Registro posterior: após esta homologação, o PostgreSQL real passou a estar disponível em localhost:5432. A aplicação e validação da migration de testemunha única/parcelas está documentada em [AJUSTES_VENDA.md](AJUSTES_VENDA.md). Isso não significa aprovação dos demais testes de infraestrutura que não foram executados neste relatório.

## Resultado e escopo autorizado

**Aprovadas as verificações automatizadas e a inspeção do PDF realizadas neste ambiente. Não é uma aprovação de execução em PostgreSQL persistente ou Docker.**

Após confirmar que Docker e PostgreSQL não estão instalados, o usuário autorizou continuar com código, lint, typecheck, build, testes isolados existentes, smoke, revisão de segurança/PDF e comparação com o protótipo, mantendo a arquitetura. Nenhuma funcionalidade foi implementada. O datasource continua PostgreSQL; não foi introduzido SQLite nem banco alternativo para executar a aplicação.

O controle do navegador foi interrompido pela ferramenta: ela não conseguiu determinar a URL atual com confiança suficiente para aplicar suas regras. Nenhuma interação foi tentada depois desse bloqueio. Portanto, **fluxo manual no navegador e inspeção de desktop/notebook/mobile não foram realizados**. A cobertura HTTP descrita abaixo não é apresentada como navegação visual ou execução manual.

## Ambiente

| Item | Ambiente observado |
| --- | --- |
| Sistema | Windows NT 10.0.26200.0 |
| Node.js / npm | v24.18.0 / 11.16.0 |
| Framework / ORM | Next.js 16.4.3 / Prisma 6.19.3 |
| Banco de testes | PGlite em memória + socket isolado, testes existentes |
| PostgreSQL persistente | Não instalado, confirmado pelo usuário |
| Docker | Não instalado, confirmado pelo usuário |
| Armazenamento de testes | Diretórios temporários fora de public, removidos pelos testes |
| PDF de inspeção | `tmp/pdfs/termo-qa-sem-validade.pdf`, três páginas fictícias de QA |

`docker`, `psql` e instalações nas pastas padrão não foram encontrados. `docker compose up -d db` falhou porque o comando não existe. `npm.cmd run db:migrate` apontou para localhost:5432 e terminou com erro de schema engine, sem sucesso de aplicação nesse banco. Não foi executado seed no banco persistente inexistente.

`npm.cmd run dev -- --hostname 127.0.0.1` iniciou em http://127.0.0.1:3000 e apresentou Ready. Foi encerrado após a tentativa de acesso pelo navegador. O `.env` não foi alterado. A inicialização do servidor não significa que operações dependentes do banco persistente foram validadas.

## Migrations, seed e drift

Ordem aplicada pelo **Prisma migrate deploy real ao banco isolado do teste HTTP**, não a um servidor PostgreSQL nativo:

1. `202610270001_initial`
2. `202610270002_integrity`
3. `202610270003_requests_settings_identifiers`
4. `202610270004_admin_cruds`
5. `202610270005_collaborator_requests`
6. `202610270006_sales_terms`

O teste executou seed duas vezes e Prisma migrate diff com exit-code, sem drift. Confirmou 4 produtos, 10 unidades (8 AVAILABLE), 1 solicitação demonstrativa e nenhuma venda antes do fluxo de venda; não houve duplicação nem baixa pelo seed. Nenhuma migration/schema foi alterada nesta homologação.

## Fluxo funcional coberto

Validação automatizada por serviços reais, Prisma Client e banco isolado:

- CRUD de produto e imagens reais processadas por Sharp, reordenação/remoção e armazenamento em arquivos; unidades com série e/ou patrimônio, unicidade e estoque derivado.
- Cadastro/edição/ativação de colaboradores e pessoas autorizadas; senha scrypt, login por credenciais, inativação e revogação de sessões. Formulários de cadastro/login renderizados no smoke; o envio desses formulários não foi testado em navegador.
- Carrinho autenticado, quantidades, preço definido pelo servidor, conferência, envio idempotente e PurchaseRequest. O envio da solicitação não gera Sale, não reserva unidades e não reduz estoque.
- Aprovação, seleção exclusiva de AVAILABLE do produto correto, quantidade exata de unidades distintas, pagamento e três pessoas ativas distintas.
- Conferência sem alteração do estoque, expiração e recusa de dados alterados.
- Confirmação de duas unidades do mesmo item com duas Sales, códigos FTV distintos, dois snapshots, duas baixas SOLD, dois PDFs e dois SaleDocuments PURCHASE_TERM.
- Conclusão de solicitação somente após vender todas as quantidades de todos os itens. Repetição da confirmação não duplica vendas.
- Alteração posterior de cadastros não muda snapshot/histórico. UPDATE/DELETE de snapshot e alterações financeiras da venda congelada são recusados pelo banco.
- Falha no segundo PDF ou na segunda gravação de storage desfaz o item inteiro e remove arquivos novos sem referência. Não restam vendas/snapshots/baixas/conclusão parcial.

Os cenários são cobertos por testes distintos; não foi executado um único fluxo ponta a ponta manual. No teste HTTP, dados sintéticos e sessões são preparados diretamente no banco isolado, sem autenticação manual.

## HTTP, páginas e permissões

`npm.cmd run test:http` passou, servindo o build em modo production em porta aleatória. Cobriu **22 páginas administrativas**: dashboard, produtos/lista/novo/detalhes/edição, unidades/lista/nova/detalhes/edição, colaboradores/lista/novo/detalhes/edição/senha, pessoas autorizadas/lista/nova/detalhes/edição, solicitações/lista/detalhes, vendas e configurações. Também verificou:

- Catálogo/home e detalhes públicos sem patrimônio/série e sem hashes de senha.
- Carrinho, conferência, Minha Conta e detalhes próprios; isolamento de solicitações entre colaboradores.
- Formulário de conversão, conferência de venda, detalhes da venda, histórico administrativo e Minhas compras com link do termo.
- Acesso sem sessão, perfil incorreto, token inválido e administrador inativo recusados nas rotas protegidas.
- Admin e colaborador dono recebem o PDF; outro colaborador e anônimo recebem 404.
- PDF baixado possui SHA-256 igual ao registro, Content-Type application/pdf, Content-Disposition attachment e Cache-Control privado no-store.
- Chave de storage não é serializada no HTML dos históricos.
- Acessos diretos por `/storage/documents/<chave>`, `/documents/<chave>` e `/media/products/<chave-pdf>` retornam 404, inclusive com sessão administrativa.

Foi ampliado apenas o teste HTTP para incluir vendas/configurações e essas tentativas de acesso estático ao PDF. Nenhum endpoint novo foi criado.

## Segurança revisada

Revisados autenticação, sessões, proxy, autorização de documentos, storage e consultas de vendas:

- Cookies de admin/colaborador separados, HttpOnly/SameSite, token aleatório com hash persistido, expiração e status ativo verificados no servidor. Credenciais usam scrypt; payloads são validados com Zod.
- Server Actions/serviços exigem perfil autorizado; rota privada revalida sessão, pessoa ativa e propriedade da venda. Leitura valida cabeçalho PDF, tamanho e SHA-256.
- Storage rejeita caminhos arbitrários/chaves inválidas e configuração dentro de public, inclusive diferença de maiúsculas no Windows. Não foram encontrados PDFs físicos em public.
- SaleSnapshot permanece append-only e valores/referências da venda congelados. Constraints de quantidade, origem, unidade e documentos permanecem nos arquivos de migration.
- `npm.cmd audit --json`: **zero vulnerabilidades** (0 críticas/altas/moderadas/baixas; 545 dependências reportadas). A primeira tentativa restrita falhou no endpoint npm; a repetição com acesso de rede autorizado foi concluída com sucesso.

Não foi realizado pentest externo nem teste de contenção em PostgreSQL nativo. Nenhum dado real, senha ou token foi incluído neste relatório.

## PDF e armazenamento

Executado `node node_modules/tsx/dist/cli.mjs scripts/pdf-qa.ts`, com o renderer de produção e dados fictícios. As três páginas A4 foram renderizadas em PNG e inspecionadas. Conferidos logo/timbrado em todas as páginas, comprador/CPF, equipamento, marca/modelo, série/patrimônio, acessórios, conservação, funcionamento/defeitos, valores, parcelas, datas, representante/cargo, testemunhas/CPF, quatro linhas de assinatura e paginação. Não foram observados cortes, sobreposições ou falhas de acentuação no exemplo.

O teste de PDF também confere tamanho A4, origem/hash do DOCX, cláusulas extraídas do modelo original, campos em formato brasileiro e texto extenso atravessando páginas. Não foi necessário alterar texto jurídico ou layout.

O arquivo de QA não é uma venda real nem documento para assinatura. PDFs de vendas dos testes são gerados pelo serviço de conversão e gravados em storage temporário privado com SaleDocument. O padrão de execução da aplicação continua `DOCUMENT_STORAGE_PATH=./storage/documents`, fora de public; `.env` e volumes não foram alterados.

Banco e filesystem não compartilham transação distribuída. A compensação de arquivos foi exercitada nos testes de falha; interrupção abrupta ainda exige conciliação operacional. Os testes não comprovam durabilidade após restart de containers.

## Protótipo e responsividade

Inspecionadas as referências inicio.png, produtosAdmin.png, configAdmin.png, carrinho.png e LoginAdmin.png em `docs/prototipoFigmaSiteFeira/`, comparando sua organização com os componentes/CSS existentes. Código mantém azul #0855e7, navy #091c3e, fundo claro, hero em colunas, sidebar administrativa, cards arredondados e campos/botões consistentes. A imagem do hero continua sendo a ilustração SVG já adotada, em vez da fotografia do protótipo; nenhuma imagem foi substituída nesta homologação.

Revisão estática identificou regras para desktop/notebook/mobile: grids reduzidos em 1100/800/480 px, hero em coluna abaixo de 800 px, catálogo com uma coluna abaixo de 480 px, formulários em uma coluna, tabelas com rolagem horizontal e conferência em uma coluna abaixo de 800 px. **Isso é revisão de código, não evidência de renderização nesses tamanhos.** Não foi feita correção visual sem evidência do navegador.

## Auditoria executada

| Comando/verificação | Resultado |
| --- | --- |
| `npm.cmd run db:validate` | Aprovado |
| `npm.cmd run lint` | Aprovado, zero avisos |
| `npm.cmd run typecheck` | Aprovado |
| `npm.cmd run build` | Aprovado, sem avisos |
| `npm.cmd test` | 53 testes aprovados |
| `npm.cmd run test:http` | 1 integração aprovada, incluindo migrations/seed/drift e autorização de PDFs |
| `npm.cmd run test:smoke` | Aprovado; páginas públicas e fronteiras de acesso |
| `npm.cmd audit --json` | Zero vulnerabilidades |
| PDF gerado/renderizado | Três páginas inspecionadas; teste de texto extenso aprovado |
| PostgreSQL real / concorrência nativa / Docker | Não executados; dependências ausentes |

O teste de chamadas concorrentes existente em PGlite passou, mas **não é considerado validação da concorrência PostgreSQL real**: ele não reproduz o paralelismo de conexões nativas.

## Problemas encontrados e alterações

Nenhum bug funcional foi reproduzido nos checks concluídos. Não houve correções no código da aplicação, schema, migrations, texto jurídico ou arquitetura. Houve ampliação da cobertura HTTP de páginas e URLs privadas e criação deste relatório. Falhas de ambiente: ausência de Docker/PostgreSQL; falha inicial de rede da auditoria npm (resolvida); bloqueio da ferramenta de navegador (sem contorno).

## Pendências de infraestrutura autorizadas

1. **PostgreSQL persistente real:** aplicar as seis migrations em ordem, verificar status/drift e executar seed duas vezes em banco de homologação, conferindo idempotência.
2. **Concorrência com conexões PostgreSQL nativas:** dois admins/duas conexões preparando solicitações distintas para a mesma EquipmentUnit; uma confirmação deve vencer, outra receber erro amigável, com apenas uma Sale/SOLD e sem snapshots/documentos órfãos. Não substituir por PGlite.
3. **Docker Compose:** executar `docker compose up -d --build`, validar saúde do db, conclusão de migrate e início de app/volumes.
4. **Persistência após restart:** executar `docker compose restart` e comprovar dados, PDFs e autenticação; verificar que os documentos físicos permanecem no volume privado.

Com as dependências disponíveis, os comandos corretos já existentes são:

```powershell
docker compose up -d db
npm.cmd run db:validate
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run db:seed
npm.cmd exec prisma migrate status
# Comparar o banco com prisma/schema.prisma usando migrate diff, sem reset.
npm.cmd run dev

docker compose up -d --build
docker compose ps
docker compose logs migrate app
docker compose restart
```

O bloqueio da revisão interativa está registrado separadamente nas limitações de execução; não foi tratado como bug da aplicação ou contornado por mudança de arquitetura. Esta homologação termina aqui, sem recibo de entrega ou outra funcionalidade.
