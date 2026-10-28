# Identidade visual e preparação para produção

Data: 28/10/2026. Escopo exclusivamente visual e operacional, após as Etapas 1 a 5. Banco, migrations, regras de venda, estoque, solicitações, recebimentos, autenticação, permissões, rotas e Server Actions não foram alterados.

## Referência e paleta

Referência consultada: [site oficial Sim Digital](https://www.sim.floripa.br/). O CSS publicado contém preto `#0F0F0F`, grafite `#323333`, branco `#FFFFFF`, fundo `#FAFAFA`, cinza `#646666` e cinza claro `#CCCCCA`. A assinatura quente utiliza `linear-gradient(90deg, #FF0006 44%, #FFD500 100%)`.

O site não define um único laranja sólido como cor principal. O laranja da aplicação foi derivado da faixa intermediária desse degradê, acompanhado de variantes mais escuras para legibilidade; não é apresentado como um código oficial de manual de marca. A estrutura da Feira Tech foi preservada, sem copiar o layout institucional.

| Uso | Token | Cor |
| --- | --- | --- |
| Ação principal / item ativo | `brand-primary` | `#FF6B03` |
| Hover principal | `brand-primary-hover` | `#EB5C00` |
| Texto sobre botão laranja | `brand-on-primary` | `#0F0F0F` |
| Links, destaques e números | `brand-accent-text` | `#A83C00` |
| Gráfico principal | `brand-chart-primary` | `#B94600` |
| Gráfico secundário / texto | `brand-dark` | `#323333` |
| Sidebar / rodapé | `brand-black` | `#0F0F0F` |
| Superfície / fundo | `brand-white` / `brand-background` | `#FFFFFF` / `#FAFAFA` |
| Texto secundário | `brand-muted` | `#646666` |
| Sucesso / recebido / disponível | `success` | `#167044` |
| Atenção | `warning` | `#815000` |
| Erro / destrutivo | `danger` | `#B42335` |

A fonte única é `src/theme/palette.json`. `scripts/sync-theme.mjs` gera `src/app/theme.css` e materializa as cores de `src/theme/equipment.svg` em `public/images/equipment.svg`, inclusive para renderizadores de SVG que não interpretam variáveis CSS. O relatório executivo PDF lê o mesmo JSON. Componentes usam variáveis, sem novos códigos hex dispersos. O gerador jurídico permanece intacto, incluindo suas cores existentes.

Após editar a paleta:

```powershell
node scripts/sync-theme.mjs
node scripts/check-theme.mjs
```

Versionar a fonte e os arquivos gerados. O verificador também recusa CSS/SVG desatualizados em relação ao JSON.

## Marca e aplicação

O logotipo existente em `assets/term/header.png` foi reutilizado por recorte mecânico, sem redesenho, recoloração ou redimensionamento dos pixels: região x=620, y=75, largura=600, altura=145. O resultado está em `public/brand/sim-digital.png`; o timbrado original não foi alterado. A exibição usa largura responsiva e altura automática sobre base branca, mantendo a proporção e a assinatura original. Feira Tech continua sendo o nome do sistema.

O tema global atende header, hero, catálogo, categorias, cards, filtros, carrinho, autenticação, Minha Conta, formulários, tabelas, badges e administração. Sidebar preta, textos claros e item ativo laranja; botões secundários neutros e destrutivos vermelhos. Verde permanece nos estados semânticos. O gráfico de evolução usa laranja para valor e grafite para quantidade, com legenda correspondente. Não houve mudança nos cálculos, filtros, dados ou CSV dos relatórios. O PDF executivo recebeu somente cores; os termos jurídicos e documentos já emitidos não foram modificados.

Tipografia local Segoe UI/Arial, grids, espaçamentos e pontos de quebra existentes foram mantidos. A sidebar desktop ganhou rolagem vertical para acomodar a marca e manter o menu acessível em telas de menor altura.

## Contraste e avisos

`scripts/check-theme.mjs` calcula contraste pela luminância relativa sRGB. Resultados observados:

| Combinação | Contraste |
| --- | --- |
| Texto escuro / laranja primário | 6,71:1 |
| Texto escuro / hover laranja | 5,53:1 |
| Texto laranja escuro / branco | 6,34:1 |
| Texto secundário / branco | 5,78:1 |
| Branco / preto | 19,17:1 |
| Texto secundário claro / preto | 11,92:1 |
| Foco / branco | 6,34:1 |
| Foco claro / preto | 8,61:1 |
| Sucesso / fundo de sucesso | 5,64:1 |
| Erro / fundo de erro | 5,87:1 |
| Aviso / fundo de aviso | 6,23:1 |
| Gráfico laranja / branco | 5,33:1 |

O botão principal usa texto escuro, evitando branco sobre laranja claro. Foco permanece visível, com variante clara sobre fundos escuros. A preferência por movimento reduzido continua respeitada. Esses testes de pares de cores não substituem uma auditoria completa de acessibilidade.

O aviso de smooth scroll foi tratado com `data-scroll-behavior="smooth"` no elemento HTML, conforme a documentação local do Next 16. O smoke verifica o atributo nas quatro páginas públicas principais.

Para imagens: hero declara a dimensão real do SVG (800×520) e mantém altura automática; marca mantém 600×145 proporcional; galeria, previews e detalhes administrativos usam `fill` em contêineres relativos com dimensões definidas e `object-fit`; miniaturas da tabela declaram 64×48 também no CSS. Upload, armazenamento e seleção de fotos não mudaram. As causas dos avisos de dimensões foram corrigidas no código; a ausência dos avisos no console precisa ser confirmada no navegador, cuja sessão não pôde ser concluída nesta execução.

## Validações e limites

- Lint sem warnings, typecheck e build de produção passaram.
- 67 testes passaram, abrangendo regras, autorização, PDF, snapshots, transações e financeiro.
- Smoke passou: páginas públicas, redirecionamentos de proteção, documentos privados e atributo de scroll.
- Integração HTTP passou: 24 páginas administrativas, catálogo, carrinho, conta, históricos, conversão e isolamento de documentos. Usa PostgreSQL isolado de teste via PGlite; não representa uma nova homologação de infraestrutura nativa.
- Contrastes e sincronização dos tokens passaram.
- As seis páginas do relatório executivo fictício foram renderizadas e inspecionadas, sem cortes ou sobreposições. Logo e ilustração recolorida também foram inspecionadas como imagens locais.
- Compose de produção passou em `config --quiet`. Não houve deploy nem inicialização dessa composição.
- O primeiro build encontrou o DLL do Prisma bloqueado pelo Next local. O servidor foi parado temporariamente; a nova execução passou. Não foi necessário alterar dependências ou arquitetura.

**Pendente: revisão visual interativa em desktop, notebook e mobile**, comparando site público, administração, Dashboard de Vendas e Relatórios. A ferramenta de computador encerrou o acesso por não conseguir determinar com segurança a URL do navegador; não foi contornada por automação alternativa. Foram revisados CSS, pontos de quebra e HTML servido, mas não se afirma validação visual das telas nesses três tamanhos. Conferir também o console quanto aos avisos de scroll e imagem durante essa revisão.

O roteiro de produção está em [DEPLOY.md](DEPLOY.md). Permanecem planejados para o servidor: build Linux da imagem, inicialização do Compose de produção, domínio/HTTPS e persistência após restart. Nenhuma dessas operações foi executada automaticamente.
