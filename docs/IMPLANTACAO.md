# Implantação privada da Feira Tech

Registro histórico. O modo de acesso foi posteriormente alterado para HTTP/IP na porta 3001, conforme [DEPLOY_IP.md](DEPLOY_IP.md). Os serviços e volumes continuam no mesmo projeto de produção.

Implantação de 28/10/2026, autorizada após a preparação de produção. Aplicação do commit `8a9ac48871feeb70df8ac171c9eb5055bf468cfa`, acrescida da configuração operacional `compose.tunnel.yml`.

## Ambiente e isolamento

- Ubuntu 24.04.4 LTS, x86_64, Docker instalado por Snap e Compose v5.5.1.
- Aproximadamente 32 GB RAM e 50 GB livres no volume do sistema na inspeção inicial.
- Servidor compartilhado, atrás de NAT; Nginx e containers de outros projetos já existentes.
- Na inspeção final, `projjoao_fibra`, `projjoao_osticket`, `projjoao_comercial` e `frontend-dashboard` estavam em ciclo de restart, com mais de 7.600 reinícios acumulados cada. São containers antigos (criados em 2025), fora do escopo; não foram reiniciados, reconfigurados ou corrigidos por esta implantação. Os demais serviços ativos observados mantiveram uptime de cinco dias. A configuração do Nginx continuou válida.
- Nenhuma alteração nos projetos existentes, no Nginx, no firewall ou no encaminhamento de portas. Não foram instalados pacotes nem executados atualização ou reboot do host.
- Projeto Compose exclusivo `feira-tech-prod`, com PostgreSQL 17, app e job de migrations. Proxy Caddy não iniciado nesse modo.
- App publicado apenas em `127.0.0.1:3140`; PostgreSQL sem porta publicada no host. Rede interna e volumes nomeados próprios.

Arquivos operacionais ficam em `~/feira-tech/`, sob o usuário de implantação. Checkout enviado por arquivo Git do commit aprovado, sem `.env` local, banco, uploads, PDFs privados ou senhas locais. Release em `~/feira-tech/releases/8a9ac48`; ambiente em `~/feira-tech/.env.production`, com permissão 0600 e senha aleatória exclusiva do banco. O arquivo `RELEASE_COMMIT` registra a origem.

## Acesso

O operador abre um túnel SSH para o loopback remoto 3140 e usa `http://localhost:3140`; o transporte remoto é cifrado pelo SSH. Ver [DEPLOY.md](DEPLOY.md) para comando e restrições dos cookies Secure em localhost. O túnel precisa permanecer aberto; não existe publicação em domínio ou URL pública nesta implantação.

Foi criada somente a primeira conta administrativa informada pelo responsável, com senha aleatória em arquivo privado `~/feira-tech/admin-initial-password` (0600). O segredo não está neste repositório, nos logs de implantação ou no histórico de comandos. A recuperação é feita pelo próprio operador na sessão SSH. Não foi usado seed, nem copiado qualquer dado demonstrativo. Configuração da feira, produtos, pessoas autorizadas e colaboradores devem ser preenchidos pelos fluxos existentes.

## Verificações

- Build Linux real dos targets `app` e `migrate`: concluído.
- Oito migrations aplicadas na ordem, job encerrado com código zero.
- `prisma migrate status`: schema atualizado; `migrate diff` entre banco real e schema Prisma: nenhuma diferença detectada, saída zero.
- PostgreSQL e app com healthchecks saudáveis; runner executando como UID 1001.
- Acesso HTTP local através do túnel: login respondeu 200 e cabeçalho `X-Content-Type-Options: nosniff` presente.
- Login pela Server Action existente, com senha da conta criada: passou. Cookies `Secure`, `HttpOnly` e `SameSite=Lax` verificados.
- Dashboard, produtos, colaboradores, pessoas autorizadas, solicitações, vendas, configurações, Dashboard de Vendas e Relatórios responderam 200 com autenticação.
- Sem autenticação, administração redirecionou ao login e rota de documento inexistente retornou 404.
- Um administrador, nenhum produto e nenhuma venda: banco iniciado sem fixtures. Não foi criado termo fictício no banco de produção.
- Login e logout também passaram diretamente por `localhost:3140` no servidor, sem sobrescrever Host ou cabeçalhos de encaminhamento; a sessão usada nesse teste foi encerrada.
- Restart real somente de `db` e `app`: o cadastro administrativo permaneceu e o login foi repetido com sucesso. Marcadores temporários escritos como UID 1001 nos volumes de documentos e imagens persistiram após restart e foram removidos depois da conferência. Isso valida a persistência dos volumes, sem gerar PDF fictício em produção.

O primeiro teste HTTP entre containers usou uma origem diferente do hostname interno e foi corretamente recusado pela proteção de Server Actions. O teste foi ajustado para encaminhar a origem efetiva `localhost:3140`; nenhuma permissão, regra de origem ou autenticação foi relaxada na aplicação.

## Operação e limites

Os comandos devem ser executados na release com `--env-file "$HOME/feira-tech/.env.production" -f compose.production.yml -f compose.tunnel.yml`. Os logs de build e inicialização ficam em `~/feira-tech/`, sem conter os segredos gerados.

Antes da abertura geral, definir domínio e HTTPS, integrar ao proxy existente sem colisão de portas, configurar a feira e concluir a revisão visual interativa pendente. Backups externos e recuperação devem seguir o roteiro de [DEPLOY.md](DEPLOY.md). Não há agendamento de backup externo configurado por esta implantação. Não foram realizados testes de venda ou alterações financeiras em produção.
