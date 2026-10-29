# Gestão de administradores e perfil

Implementação de 28/10/2026. Escopo: acesso administrativo, perfil e senhas. Nenhuma regra de produto, carrinho, solicitação, estoque, venda, financeiro, relatório ou documento foi alterada.

Atualização de 29/10/2026: o mínimo administrativo foi reduzido para 8 caracteres na criação, confirmação, troca própria e redefinição. O máximo continua 128. Essa atualização foi publicada na release `317dc30`, conforme [DEPLOY_CONFIGURACOES_SENHAS.md](DEPLOY_CONFIGURACOES_SENHAS.md). A publicação inicial descrita ao final corresponde à release anterior.

Na atualização da política, lint, typecheck, build, 98 testes da suíte principal e três testes de integração HTTP passaram. Os testes exercitam criação/troca/redefinição com exatamente oito caracteres, limites 7/8/128/129 e atributos HTML/texto de ajuda. A política dos colaboradores continua com mínimo de 12; hash, autenticação e revogação de sessões permanecem inalterados.

## Rotas e comportamento

| Rota | Função |
| --- | --- |
| `/admin/administradores` | Busca por nome/e-mail, filtro ativo/inativo, paginação e ações |
| `/admin/administradores/novo` | Cadastro com confirmação de senha |
| `/admin/administradores/[id]` | Dados seguros e até 30 eventos recentes da auditoria |
| `/admin/administradores/[id]/editar` | Nome, e-mail validado e status, com controle de versão |
| `/admin/administradores/[id]/senha` | Redefinição de outro administrador |
| `/admin/perfil` | Dados da própria conta; edição somente do nome |
| `/admin/perfil/senha` | Troca da própria senha com verificação da senha atual |

Menu **Administradores** na sidebar; avatar abre Meu perfil, Alterar senha e Sair. Telas seguem tokens e componentes visuais existentes, com mensagens, estados vazios, confirmação de desativação/redefinição e botões pendentes. Último acesso não foi acrescentado: não há registro histórico confiável de login; sessões revogáveis não servem como substituto desse dado.

## Banco e auditoria

Nova migration **`202610280009_admin_management`**, sem reescrever migrations anteriores:

- `Admin.credentialVersion Int @default(0)`: versão interna de credenciais, não enviada à interface.
- Enum `AdminAuditAction`: CREATE, UPDATE, ACTIVATE, DEACTIVATE, RESET_PASSWORD, CHANGE_PASSWORD.
- `AdminAuditEvent`: id, actorAdminId, targetAdminId, action, metadata JSON mínima e createdAt; relações Restrict e índices por ator/data e alvo/data.
- Triggers rejeitam UPDATE, DELETE e TRUNCATE da auditoria. Relações impedem exclusão física de contas referenciadas. A aplicação não oferece exclusão de administradores.

Eventos e alterações de conta são gravados na mesma transação. Metadata guarda somente campos alterados, status ou indicação de revogação; nunca senha, hash, token ou conteúdo do formulário. A interface de auditoria mostra ação, responsável e data/hora em America/Sao_Paulo. O ator é identificado pelo ID persistido; seu nome exibido corresponde ao cadastro atual. Contas preexistentes e bootstrap anterior não recebem eventos históricos inventados. O seed de desenvolvimento continua válido com a versão zero por default; não houve novas credenciais fictícias.

## Segurança

- Cada Server Action autentica antes de operar; o serviço revalida conta ativa, papel ADMIN, sessão existente e validade dentro da transação de gravação. Colaborador não acessa as rotas nem cria administradores.
- Schemas Zod estritos e atribuição explícita dos campos. E-mail normalizado com trim/lowercase, formato e unicidade validados; senha administrativa de 8 a 128 caracteres com scrypt e salt aleatório. Política ajustada em 29/10/2026, compartilhada entre Zod e HTML; colaboradores mantêm o mínimo anterior. Hash, autenticação e revogação não foram alterados.
- Listas, detalhes e retornos usam seleção explícita sem passwordHash ou credentialVersion. Senhas nunca ficam em metadata ou mensagens de erro.
- Perfil altera apenas nome. O próprio e-mail não pode ser alterado também pelo CRUD geral. Mudança de e-mail de outro admin é validada e encerra suas sessões; não foi implementada verificação de posse de caixa postal por e-mail.
- Redefinição de outro administrador encerra todas as sessões dele. Não é possível usar esse fluxo para redefinir a própria senha sem informar a senha atual.
- Troca própria valida senha atual, confirmação e não reutilização imediata; encerra **todas** as sessões, inclusive a atual. Redireciona ao login com “Senha alterada com sucesso.”. Tentativas da troca própria são limitadas a oito em 15 minutos pelo mecanismo existente de AuthThrottle.
- Desativação revoga sessões. Reativação não restaura sessões antigas. Nenhum admin desativa a si mesmo pelo CRUD, inclusive por POST adulterado.
- Gravações sensíveis serializam a tabela Admin com trava transacional; verificam o último ativo e a sessão do ator **depois** de adquirir a trava. Duas operações concorrentes não podem deixar o sistema sem admin ativo.
- Emissão de sessão ADMIN usa a mesma trava e compara a versão de credenciais verificada no login com a versão atual. Isso impede que um login iniciado com a senha antiga conclua depois de uma redefinição, troca de e-mail ou desativação. A autenticação de colaboradores mantém seu fluxo anterior.
- Controle otimista de updatedAt rejeita formulários de edição, status e redefinição que ficaram obsoletos.

## Validação

Schema validado e migration aplicada no PostgreSQL **17.11 de localhost:5432**, banco de desenvolvimento `feiratech`. Comparação banco/schema Prisma retornou **nenhuma diferença**. A suíte nativa aplica as nove migrations em schema temporário aleatório, com prefixo validado `admincheck_`, e remove esse schema ao terminar; não cria fixtures no schema público.

Comandos desta etapa:

```powershell
npm.cmd run db:validate
npm.cmd run db:generate
npm.cmd run db:migrate
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:http
npm.cmd run test:smoke
npm.cmd run test:admin-native
node node_modules/prisma/build/index.js migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
```

A suíte principal passou com 81 testes, incluindo os 14 da nova suíte de serviço. A integração HTTP passou com dois testes e cobre os fluxos anteriores e sete novas rotas, cadastro/duplicidade, perfil, senha atual incorreta, troca própria, reset de outro admin, bloqueio de sessão antiga, desativação, proteção contra colaborador/anônimo e ausência de hashes no HTML/RSC. Smoke cobre também as sete novas rotas. A suíte nativa passou com 16 testes, incluindo concorrência com duas conexões PostgreSQL independentes e os fluxos HTTP com build de produção e banco real. `test:admin-native` requer build atual e credencial DATABASE_URL com permissão para criar/remover um schema de teste no banco configurado.

Nos testes HTTP, requisições anônimas podem ser recusadas pelo middleware com 307 antes da execução da Server Action; quando a Action redireciona, o status é 303. Ambos levam ao login, sem gravar a conta tentada. Não há alegação de revisão visual interativa de navegador nesta etapa.

## Roteiro manual

1. Execute as migrations e `npm.cmd run dev`; entre com uma conta administrativa ativa.
2. Abra Administradores. Busque por nome/e-mail, filtre status e crie uma conta de teste. Tente e-mail duplicado, senha curta e confirmação diferente; nenhum cadastro inválido deve ser salvo.
3. Abra Ver/Editar e confira a auditoria. Edite o nome; confirme a troca de status de outra conta. A própria conta não oferece desativação; o servidor também rejeita a tentativa.
4. Entre com o novo admin em outro navegador ou janela privada. Na conta original, redefina a senha dele. A sessão anterior deve perder acesso; a nova senha deve permitir login.
5. Pelo avatar, abra Meu perfil: apenas o nome é editável. Vá a Alterar senha, teste senha atual incorreta e reutilização; depois defina uma senha nova. Todas as sessões dessa conta devem encerrar e o login deve mostrar sucesso.
6. Desative uma conta a partir de outro admin: login e sessões antigas devem ser recusados. Reative e confirme que é necessário novo login.
7. Confira que nunca é possível desativar a própria conta nem o último ativo. Não há botão de exclusão física. Valide novamente os módulos existentes conforme seus roteiros.

## Publicação em produção

Esta melhoria foi publicada no servidor HTTP/IP em 28/10/2026, mediante solicitação posterior de deploy. A release de aplicação é `7c77c03`, e a migration 009 foi aplicada também ao PostgreSQL de produção. Backup, testes da imagem Linux e verificações estão em [DEPLOY_ADMINISTRADORES.md](DEPLOY_ADMINISTRADORES.md).

Nas próximas atualizações: fazer backup coordenado de banco e arquivos, disponibilizar a nova release mantendo `.env.production`, projeto `feira-tech-prod` e volumes existentes, construir os targets app/migrate, aplicar as migrations e iniciar o app atualizado. Usar `compose.production.yml` + `compose.ip.yml` enquanto estiver vigente o acesso por IP. Não executar seed, reset, `migrate dev` ou `down -v`. Evitar executar versões antigas e novas simultaneamente durante operações de senha; validar login e os novos fluxos após a atualização. A configuração de HTTP/HTTPS e cookies do ambiente não foi alterada por esta melhoria.
