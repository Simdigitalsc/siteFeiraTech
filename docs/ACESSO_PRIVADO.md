# Acesso privado durante a preparação

> **Histórico:** em 12/11/2026 o responsável autorizou reabrir o acesso público. O modo atual é `compose.production.yml` + `compose.ip.yml`, em http://45.235.54.130:3001. Ver [DEPLOY_IP.md](DEPLOY_IP.md). O procedimento abaixo descreve o período privado e poderá ser reaplicado somente mediante nova solicitação.

Em 09/11/2026, por solicitação do responsável, o acesso público foi suspenso até o lançamento. A imagem da aplicação permanece na release `317dc30`; nenhuma regra de negócio, migration, senha ou dado foi alterado.

## Acesso pelo computador do responsável

No PowerShell, manter este comando em execução e informar a senha SSH quando solicitado:

```powershell
ssh -N -L 127.0.0.1:3140:127.0.0.1:3140 -p 22001 -o ExitOnForwardFailure=yes -o ServerAliveInterval=60 ppereira@45.235.54.130
```

Abrir **http://localhost:3140/admin/login** e usar a conta administrativa existente. A senha SSH e a senha do sistema são credenciais distintas. O comando permanece sem saída após autenticar; isso é normal. Encerrar com Ctrl+C. A porta local 3140 precisa estar livre. O túnel de validação foi encerrado ao concluir a operação; cada acesso requer abrir o túnel acima.

O catálogo também pode ser conferido em http://localhost:3140. Pessoas sem acesso SSH ao servidor não alcançam o site pela Internet. Usuários com privilégios no próprio servidor continuam tecnicamente capazes de acessá-lo; não foram alterados os acessos administrativos dos outros sistemas. Conteúdo já baixado antes da restrição não pode ser recolhido por esta mudança.

## Configuração em produção

- Checkout: `~/feira-tech/current`, projeto Docker `feira-tech-prod`.
- Combinar exclusivamente `compose.production.yml` e `compose.tunnel.yml`.
- App: `127.0.0.1:3140:3000`; antigo binding público 3001 removido.
- `APP_URL=http://localhost:3140`, `SESSION_COOKIE_SECURE=false` para HTTP local transportado pelo SSH. Cookies HttpOnly e SameSite=Lax preservados.
- `.env.production` permanece fora do checkout, com permissão 0600. Cópia anterior: `~/feira-tech/.env.before-private-20261109`.
- Banco sem porta publicada. Mesmos volumes de banco, imagens e documentos. Mesmo container PostgreSQL; somente o app foi recriado, sem build.
- Nenhuma alteração global de firewall, NAT ou configuração dos outros sistemas. A inspeção dos proxies Apache/Nginx habilitados não encontrou encaminhamento para a Feira Tech.

Operação e futuros deploys, mantendo o modo privado:

```bash
cd ~/feira-tech/current
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.tunnel.yml config --quiet
sudo docker compose --env-file "$HOME/feira-tech/.env.production" \
  -f compose.production.yml -f compose.tunnel.yml up -d db migrate app
```

Não combinar `compose.ip.yml` com o override privado. Não executar `down -v`, seed ou reset. A opção **Feira ativa** continua sendo uma regra de aceitação de pedidos, independente desta restrição de rede.

## Validação

- Compose válido; aplicação e PostgreSQL saudáveis.
- Mesma imagem da aplicação e mesmos volumes de storage; identificador do container PostgreSQL preservado.
- `ss` e Docker confirmaram somente `127.0.0.1:3140`, sem listener 3001.
- HTTP interno e pelo túnel real: `/admin/login` retornou 200.
- Verificação externa: `45.235.54.130:3001` recusou conexão.
- Login e cadastro de produtos permanecem disponíveis pelo túnel. Não houve redefinição de senha, criação de produtos fictícios nem teste de login com a credencial real nesta operação.
- Alteração operacional de Compose/documentação; não houve mudança no código da aplicação e não foi necessário reconstruir a imagem ou executar migrations.

## Lançamento

Reabrir somente com autorização do responsável. Preferir domínio e HTTPS conforme `DEPLOY_IP.md`; manter o mesmo banco e volumes, ajustar `APP_URL` e cookie seguro. Se o responsável optar novamente por HTTP/IP, substituir o override privado pelo `compose.ip.yml`, restaurar `APP_URL=http://45.235.54.130:3001` e recriar somente o app. Isso tornará o catálogo público imediatamente. Não reinstalar nem recriar os volumes.
