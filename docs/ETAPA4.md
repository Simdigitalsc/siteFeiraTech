# Etapa 4 — Vendas por unidade e termo de compra

> Atualização de 28/10/2026: as regras de responsáveis e parcelas descritas na entrega original abaixo foram substituídas pelos [ajustes do fluxo de venda](AJUSTES_VENDA.md). Novas vendas usam representante e uma testemunha distintos, e a última parcela absorve diferenças de centavos. O conteúdo abaixo registra a entrega original.

Entrega de 27/10/2026. As etapas anteriores foram preservadas. O catálogo é público; carrinho e solicitações exigem colaborador; conversão exige administrador. O recibo de entrega não foi desenvolvido.

## Fluxo e regras

1. O admin aprova uma PurchaseRequest e abre **Converter em venda** em um item.
2. Escolhe exatamente a quantidade solicitada de unidades físicas distintas, do mesmo produto e AVAILABLE. Selecionar ou revisar não reserva unidades.
3. Define pagamento individual por unidade, inicialmente pelo preço capturado na solicitação. Os valores finais podem ser ajustados pela TI. Formas: desconto em folha, PIX, boleto e outro; formas legadas do enum continuam preservadas.
4. Seleciona três AuthorizedPerson ativas e distintas: representante, testemunha 1 e testemunha 2. O colaborador vem da solicitação, sem redigitar os dados.
5. Revisa equipamento, CPF mascarado, valores, empresa e responsáveis. A conferência tem ID UUID, pertence ao admin criador e expira em 15 minutos. Seu hash detecta alterações nas fontes/modelo.
6. Confirma explicitamente a baixa patrimonial. Cada unidade gera uma Sale COMPLETED com código único FTV-000123, SaleSnapshot e SaleDocument PURCHASE_TERM. Todas as unidades do item são confirmadas na mesma transação.
7. Quando todos os itens/quantidades estão vendidos, completedAt é preenchido. APPROVED continua significando aprovação. Uma solicitação parcialmente ou totalmente convertida mantém a aprovação e não pode ser cancelada/rejeitada pelo formulário.

Valores: decimais com até duas casas, não negativos, saldo menor ou igual ao total. Com saldo, quantidade/valor positivos, primeira data válida e soma exata das parcelas igual ao saldo. Sem saldo, quantidade/valor zero e sem data. Não foi criada regra implícita de arredondamento ou de parcela residual.

## Banco

Migration nova: `202610270006_sales_terms`; nenhuma migration anterior foi reescrita.

- PaymentMethod recebe BOLETO e OTHER.
- PurchaseRequest recebe completedAt opcional.
- SaleConversion guarda admin, item, entrada validada, hash das fontes, expiração e confirmação; não reserva estoque. Uma única conversão confirmada por item. Conversão confirmada é imutável.
- Sale recebe number autoincremental único, requestItemId, requestUnitIndex e conversionId. A combinação item/posição é única e cada Sale continua representando uma EquipmentUnit.
- SaleSnapshot recebe empresa, documento opcional, cidade/estado e termTemplateHash. Defaults vazios preservam snapshots legados sem reescrevê-los; novas emissões exigem empresa preenchida.
- Índices/FKs restritivos e triggers adidos verificam quantidade, produto, colaborador, aprovação, conclusão, snapshot, termo e unidade SOLD. Não é permitido SOLD sem venda concluída.

As proteções anteriores permanecem: snapshot append-only (UPDATE/DELETE recusados), referências/financeiro da Sale com snapshot congelados, venda concluída exige snapshot e SOLD, uma venda concluída por unidade, identificação mínima série ou patrimônio, testemunhas distintas e documentos privados múltiplos. PURCHASE_TERM e DELIVERY_RECEIPT foram preservados. Schema completo em `prisma/schema.prisma`.

## Transação, concorrência e falhas

Confirmação usa transação SERIALIZABLE, bloqueio FOR UPDATE da solicitação/item e das unidades em ordem estável, bloqueio de leitura do colaborador/responsáveis e revalidação no servidor. Uma atualização condicional AVAILABLE → SOLD confirma a disponibilidade. Índices únicos impedem duplicação mesmo fora da UI; conflitos de serialização têm até duas novas tentativas. Repetir a mesma confirmação retorna as vendas existentes.

Dentro da transação são criados Sale, snapshot, baixa, PDF real, arquivo privado e metadados SHA-256/tamanho/nome do documento. Qualquer falha conhecida desfaz as gravações relacionais e remove arquivos novos sem referência. Nenhuma conversão parcial de um item é confirmada. O arquivo é gerado exclusivamente a partir do mesmo snapshot que foi persistido.

Filesystem e PostgreSQL não compartilham uma transação distribuída. Interrupção abrupta pode deixar arquivo privado órfão; falha de conexão no COMMIT pode tornar o resultado temporariamente incerto. A limpeza consulta SaleDocument antes de remover arquivos, preserva arquivos possivelmente confirmados e registra pendência se não conseguir consultar. Nesses casos, conferir Vendas/repetir a mesma confirmação e conciliar storage com SaleDocument antes de remover órfãos. Backup deve abranger banco e arquivos. Nenhum arquivo privado é exposto por URL estática.

## Rotas e componentes

| Rota | Acesso e finalidade |
| --- | --- |
| `/admin/solicitacoes/[id]` | Admin; aprovação, conversão por item e links das vendas |
| `/admin/solicitacoes/[id]/converter/[itemId]` | Admin; unidades, pagamentos e responsáveis |
| `/admin/vendas/conferencia/[id]` | Admin criador; conferência e confirmação |
| `/admin/vendas` | Admin; lista paginada e filtros por colaborador/produto/data/pagamento |
| `/admin/vendas/[id]` | Admin; snapshot e documentos |
| `/admin/colaboradores/[id]` | Admin; histórico de compras e termos |
| `/minha-conta` | Colaborador; próprias compras e termos |
| `/documentos/[id]` | Admin ativo ou colaborador ativo dono da venda; PDF inline |
| `/documentos/[id]?download=1` | Mesma autorização; download attachment |

Download revalida perfil/status ativo e propriedade da venda, valida chave privada, tamanho, cabeçalho PDF e SHA-256. Anônimo/outro colaborador recebe 404; arquivo ausente ou corrompido recebe erro amigável sem expor o caminho. Cache privado no-store. Nomes não incluem CPF. As listas/detalhes de vendas usam snapshot mesmo após mudança nos cadastros.

Código principal: `src/lib/sale-service.ts`, `sale-validation.ts`, `sale-queries.ts`, `term-pdf.ts`, `document-storage.ts`, `sale-runtime.ts`; ações em `src/app/actions/sales.ts`; formulários/conferência/histórico nos componentes `sale-*` e `purchase-history.tsx`. Layout usa os componentes e a identidade visual existentes, com grid responsivo de conferência.

## Modelo original e PDF

Fonte de verdade: `docs/termo de compra de equipamento.docx`, SHA-256 `745af6b1c3dc2832c35e55c3c6ddabef610f61313ad399c25f3dc80b32a96cc4`. Texto e timbrado extraídos para `assets/term/` por `scripts/extract-term.ps1`; cláusulas não foram reescritas. Dados variáveis vêm do snapshot, incluindo Settings.companyName/companyDocument/companyCity/companyState e data da venda. O título segue o solicitado e as linhas de assinatura permanecem vazias.

PDFKit gera A4 com Noto Sans incorporada, logo/timbrado original em cada página, rodapé, numeração, CPF, moeda e datas brasileiras. Não exige Office ou conversão DOCX no servidor. Assets/fontes locais são incluídos no standalone e Docker; licença da fonte acompanha o projeto. O termo não possui assinatura digital.

`DOCUMENT_STORAGE_PATH=./storage/documents` é o padrão; precisa ser privado, gravável e persistente. Configuração dentro de public é recusada. Docker já monta `sale_documents`. Chaves UUID.pdf e nomes amigáveis `termo-compra-FTV-000123.pdf`; apenas metadados ficam no banco. Preserve os PDFs originais emitidos e os assets versionados; não regenere documento histórico usando os cadastros atuais.

## Como executar e testar manualmente

Node disponível; Docker, psql e pg_ctl não foram encontrados, e 127.0.0.1:5432 não respondeu na validação. PostgreSQL continua sendo o datasource. Quando estiver disponível:

```powershell
# Configurar .env a partir de .env.example, se ainda não existir.
# Preencher DATABASE_URL, POSTGRES_USER/PASSWORD/DB e SEED_PASSWORD.
docker compose up -d db
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Sem Docker, instalar/iniciar PostgreSQL 17 e executar os mesmos comandos npm. A aplicação inteira em containers pode ser iniciada com `docker compose up -d --build`; seed é opcional pelo perfil development. `.env.example` documenta também APP_URL, SESSION_COOKIE_SECURE, DOCUMENT_STORAGE_PATH e IMAGE_STORAGE_PATH. Nunca sobrescrever um `.env` existente sem revisar.

Credenciais fictícias: admin@example.test e colaborador@example.test usam SEED_PASSWORD (local de desenvolvimento já preparado: FeiraTech-Dev-2026!). O seed não redefine senha de contas existentes. Cria três pessoas autorizadas, produtos/unidades e uma solicitação PENDING; não cria vendas/PDFs nem muda estoque. No teste HTTP, foi executado duas vezes com credencial exclusiva de teste e preservou os registros.

Roteiro:

1. Entrar no admin; conferir empresa/cidade/UF em Configurações e pessoas autorizadas ativas.
2. Aprovar a solicitação demonstrativa. Conferir que estoque permanece igual.
3. Abrir Converter em venda; selecionar unidade disponível, pagamento e três pessoas distintas. Conferir dados; antes de confirmar, verificar que não existe venda/baixa.
4. Confirmar; conferir código FTV, snapshot, unidade SOLD e estoque derivado menor. Abrir/baixar o PDF e verificar todas as páginas, dados e assinaturas vazias.
5. Abrir Vendas e testar filtros, detalhes e histórico no colaborador. Entrar como dono em Minha conta e abrir Minhas compras. Com outro colaborador ou sem sessão, a URL do documento deve retornar 404.
6. Alterar nome do produto/colaborador/responsável e conferir que venda/PDF permanecem iguais. Reabrir a conferência já confirmada: não pode duplicar.
7. Solicitação de quantidade 2 exige duas unidades distintas e gera dois termos. Solicitação com vários itens só recebe completedAt após todos os itens vendidos. Tentar responsáveis repetidos/inativos, parcelas incoerentes, revisão vencida e unidade indisponível deve ser recusado sem baixa.
8. No PostgreSQL 17, preparar duas conferências para a mesma unidade e confirmar em sessões/admins distintos: apenas uma venda deve concluir. Repetir também o teste com carga e conexões reais antes de produção.

## Validações realizadas

- `npm.cmd run db:validate`: schema válido.
- `npm.cmd run lint`: sem avisos.
- `npm.cmd run typecheck`: aprovado.
- `npm.cmd run build`: aprovado, sem avisos de tracing; assets explícitos no pacote.
- `npm.cmd test`: 53 testes aprovados, abrangendo migrations/invariantes, CRUDs, autenticação, solicitações, vendas, snapshots, concorrência entre chamadas, rollback, conclusão de vários itens, storage privado e PDF real.
- `npm.cmd run test:http`: aprovado. Prisma migrate deploy aplicou as seis migrations; seed executado duas vezes; migrate diff sem drift. Build servido por Next em modo production; 20 telas administrativas anteriores e novas telas de conversão/conferência/vendas/histórico, isolamento e integridade/download de PDFs verificados.
- `npm.cmd run test:smoke`: aprovado; páginas públicas, fronteiras administrativas/colaborador e documento sem sessão.
- `scripts/pdf-qa.ts`: exemplo fictício de três páginas A4 gerado, renderizado em PNGs e conferido visualmente página a página. Teste automatizado também extrai o texto, confere cláusulas originais, origem/hash, campos brasileiros e texto extenso atravessando páginas. Saídas de QA em tmp/pdfs, ignoradas pelo Git.

O PostgreSQL dos testes é PGlite em memória, acessado pelo Prisma Client/CLI reais via socket isolado. Não substitui PostgreSQL persistente nem valida contenção com o mesmo paralelismo do servidor nativo. Não foi aplicado PRAGMA ou troca por SQLite. Testes usam storage temporário removido no encerramento.

## Pendências de ambiente e limite da entrega

Aplicar migrations/seed no PostgreSQL persistente, validar contenção em conexões reais e construir/executar a imagem Docker Linux quando as dependências estiverem disponíveis. Verificação visual interativa das novas telas em navegador e revisão jurídica final do documento preenchido seguem como homologação manual; houve validação HTTP e inspeção visual do PDF, não navegação manual do fluxo nesta sessão. Para produção, configurar volume privado, permissões, backups e conciliação operacional de arquivos órfãos após interrupção abrupta.

Nenhum recibo de entrega, assinatura digital, gateway, ERP ou etapa posterior foi iniciado.
