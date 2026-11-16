# Preparação do domínio — 12/11/2026

Objetivo autorizado: acessar `https://feiratech.sim.digital` sem porta explícita. **Ainda pendente; o endereço em funcionamento continua http://45.235.54.130:3001.**

## Diagnóstico

- Registro A `feiratech.sim.digital` inexistente no DNS público consultado em 1.1.1.1, 8.8.8.8 e diretamente em `ns17.domaincontrol.com`.
- Nameservers públicos de `sim.digital`: `ns17.domaincontrol.com` e `ns18.domaincontrol.com`. O registro informado no ISPConfig não está publicado na autoridade DNS consultada. Criar A `feiratech` → `45.235.54.130` no provedor responsável por esses nameservers; não trocar a delegação de todo o domínio.
- Servidor SSH conhecido: Apache na porta 80, host interno `172.17.1.2`; GLPI é o virtual host padrão. Porta 443 sem listener local na inspeção.
- Entrada pública `45.235.54.130:80`, testada com Host `feiratech.sim.digital` via `curl --resolve`, retorna **404 com Server nginx/1.28.3 (Ubuntu)**. A requisição não aparece no log dedicado do Apache local. Isso indica outro proxy ou encaminhamento à frente do servidor, que precisa ser identificado pelo responsável da infraestrutura.
- Entrada pública 443 apresenta certificado incompatível com `feiratech.sim.digital`; não foi ignorada a validação TLS.

## Preparação aplicada

Foi criado `/etc/apache2/sites-available/z-feiratech.conf` e habilitado no Apache existente, com ServerName específico e proxy reverso para `http://127.0.0.1:3001`. Modelo versionado: `deploy/apache-feiratech-http.conf`. ProxyRequests Off, preservação de Host e limite de upload de 42 MiB. O host padrão continua GLPI; seu arquivo permaneceu com o mesmo SHA-256. `apache2ctl configtest` passou e foi feito somente reload.

Teste HTTP local com Host do domínio em `/admin/login`: **200**. Teste externo forçando resolução para o IP: **404 no Nginx de entrada**. Isso não constitui publicação concluída do domínio.

Nenhuma alteração em app/Compose/APP_URL/cookies/banco/storage foi feita nesta preparação. APP_URL segue HTTP/IP; acesso por IP permanece disponível. Não foram emitidos certificados ou alterados outros virtual hosts.

## Pendências para concluir

1. Publicar o registro A no DNS autoritativo e verificar ausência de AAAA incorreto.
2. Identificar e obter acesso autorizado ao Nginx que atende o IP público em 80/443. Configurar virtual host exclusivo para `feiratech.sim.digital`, apontando para o backend da Feira Tech, preservando Host e cabeçalhos de protocolo, sem redirecionar portas globais de outros sistemas.
3. Emitir/instalar certificado válido no proxy de entrada e configurar renovação. Encaminhar HTTP para HTTPS e permitir uploads de 42 MiB.
4. Atualizar APP_URL para HTTPS e SESSION_COOKIE_SECURE=true; remover o binding público direto somente após validar o caminho pelo proxy e definir seu acesso ao backend. O loopback local não é alcançável por um proxy remoto.
5. Validar domínio, logins, Server Actions, uploads, PDFs e autorização. Manter banco/volumes e não executar seed/reset. Atualizar ACCESS_MODE e documentação somente após validar a publicação.

É necessário o responsável informar o painel/host de administração do DNS público e desse proxy de entrada. Não há autorização para alterar a infraestrutura dos outros sistemas ou migrar a zona inteira.
