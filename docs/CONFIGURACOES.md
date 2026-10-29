# Correção das configurações gerais

28/10/2026. Correção restrita a `/admin/configuracoes`, validação/salvamento das configurações e testes. Não houve alteração de regras ou código de produtos, estoque, vendas, solicitações, relatórios ou documentos.

## Causa e correção

A tela anterior tinha inputs e textareas com `readOnly`, um badge no lugar do controle de Feira ativa e uma ação separada que salvava apenas o WhatsApp. Essa ação também dependia da existência prévia da linha `Settings`.

A tela agora usa um formulário único com botão **Salvar configurações**. Os oito campos solicitados são editáveis: empresa, documento opcional, cidade, estado, apresentação, instruções de pagamento, instruções de retirada e WhatsApp da TI. Campos de texto usam `defaultValue`, sem bloqueios; o switch usa `checked` com `onChange`. Nome da feira, que não faz parte dos campos solicitados, permanece preservado e é exibido como texto, sem aparência de input editável.

O switch mostra **Ativa/Inativa** conforme a seleção. Mudanças de campos e status são aplicadas ao pressionar **Salvar configurações**; o botão informa o estado de salvamento e evita submissão repetida. O status utiliza o campo existente **`Settings.active`**. Não foi criado `fairActive` nem necessária migration.

Após a gravação, a ação revalida o layout e redireciona à mesma tela com mensagem **“Configurações atualizadas com sucesso.”**. O formulário recarrega os dados normalizados do banco; erros são exibidos sem gravar parcialmente os campos. Foram preservados os tokens visuais e o foco existente, com hover nos campos e status claramente identificado.

## Persistência e segurança

- Uma Server Action em `src/app/actions/settings.ts`, com autenticação obrigatória e campos explicitamente selecionados.
- Zod estrito em `settings-validation.ts`: limites de tamanho, empresa/cidade obrigatórias, UF de duas letras em maiúsculas, documento vazio convertido para NULL e WhatsApp normalizado para dígitos. A regra de telefone mantém o formato aceito anteriormente: país, DDD e número; vazio desabilita o link.
- `SettingsService` revalida a sessão ADMIN, expiração e conta ativa dentro da transação. Sessão revogada, colaborador ou admin inativo não gravam.
- A linha fixa `fair` é criada por upsert na primeira gravação, sem exigir seed. Na ausência de configurações, o formulário começa com feira inativa, preservando o bloqueio de pedidos já existente para essa condição.
- Trava e verificação de `updatedAt` impedem sobrescrever silenciosamente um formulário desatualizado. Nome da feira, id e outros campos não solicitados não são aceitos no payload do serviço.
- O formulário e a ação antigos exclusivos de WhatsApp foram substituídos pelo salvamento geral. A ação de status das solicitações não foi alterada.

As verificações de feira fechada já existiam em `PurchaseService.review` e `submit`, com a mensagem **“A feira está temporariamente fechada para novas solicitações.”**. Elas foram preservadas. O catálogo continua público; desativar a feira não desativa produtos, não baixa estoque e não altera solicitações ou vendas existentes. Repetição idempotente de solicitação já registrada continua obedecendo às regras anteriores.

## Validação

- Lint, typecheck, build e smoke passaram.
- **96 testes** da suíte principal passaram, incluindo 15 da nova suíte de configurações.
- Integração HTTP passou com **3 testes**, incluindo os fluxos anteriores, administradores e configurações.
- **16 testes em PostgreSQL 17.11 real** passaram com `npm.cmd run test:settings-native`, incluindo a Server Action e o primeiro acesso sem Settings.
- Foram testados todos os campos, normalização, versão obsoleta, invalidação de dados, permissões, ativação e fechamento. O teste HTTP confirmou catálogo visível, mensagem de feira fechada, bloqueio de envio e retomada dos pedidos ao reativar.
- Snapshot de venda existente permaneceu idêntico após mudanças nas configurações; estoque também não mudou pelo envio de solicitações.

O teste nativo cria um schema temporário com prefixo validado `settingscheck_`, aplica as migrations existentes e executa o build de produção em porta local aleatória. O schema é removido ao final. Os fixtures não sobrescrevem as configurações reais do schema público. Datasource PostgreSQL e schema Prisma permanecem inalterados; não há SQLite ou migration nova.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:http
npm.cmd run test:smoke
npm.cmd run test:settings-native
```

O teste nativo requer build atual e `DATABASE_URL` com acesso ao PostgreSQL e permissão para criar/remover um schema descartável. Foram realizados testes HTTP e de persistência; não se afirma revisão visual interativa de navegador.

## Validação manual

1. Entre como administrador em `/admin/configuracoes`. Digite nos oito campos e alterne Feira ativa; os textos devem aceitar edição e o status deve alternar Ativa/Inativa.
2. Salve e confira a mensagem de sucesso; recarregue e confirme os valores. Campo opcional vazio deve continuar vazio, sem gravar “Não informado”.
3. Teste um WhatsApp inválido ou UF inválida: o erro deve ser informado sem alteração parcial no banco.
4. Desative a feira e salve. Como colaborador, confira que o catálogo permanece visível e que a conferência/envio de novo pedido é bloqueada com a mensagem apropriada.
5. Reative e salve; um novo pedido deve voltar a ser permitido, sem baixa de estoque.
6. Tente acessar/salvar sem sessão administrativa ou com sessão de colaborador; deve ser recusado.

Esta correção foi validada localmente e no PostgreSQL real de teste e publicada, após autorização, em 29/10/2026 na release `317dc30`. Não houve alteração de `.env`, valores existentes das configurações ou regras dos demais módulos. Backup e verificações estão em [DEPLOY_CONFIGURACOES_SENHAS.md](DEPLOY_CONFIGURACOES_SENHAS.md).
