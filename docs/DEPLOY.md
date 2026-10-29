# Produção em servidor Linux

Preparação de 28/10/2026. **Nenhum deploy foi executado nesta etapa.** Os comandos abaixo são um roteiro para execução posterior no servidor. O Compose de produção é completo e independente: não o combine com o `docker-compose.yml` local, que publica outras portas e possui finalidade diferente.

Atualização: a implantação posterior por acesso privado está registrada em [IMPLANTACAO.md](IMPLANTACAO.md). A frase acima descreve a etapa original de preparação.

Atualização posterior: a publicação temporária por **HTTP/IP na porta 3001** está em [DEPLOY_IP.md](DEPLOY_IP.md). Usar `compose.production.yml` + `compose.ip.yml` nessa fase; não incluir o override de túnel. O banco e os volumes existentes são preservados.

## Servidor e domínio

- Linux com Docker Engine e plugin Docker Compose v2, Git e OpenSSL.
- Ponto inicial estimado: 2 vCPU, 4 GB RAM e 20 GB SSD livres. Ajustar memória para o build e ampliar disco conforme banco, imagens, PDFs e backups; não é dimensionamento garantido para qualquer carga.
- Subdomínio próprio com DNS A apontando ao servidor; publicar AAAA somente se IPv6 também estiver funcionando. TCP 80/443 liberados; UDP 443 é opcional para HTTP/3. SSH restrito à administração.
- Nenhuma instalação de Node ou PostgreSQL no host é necessária: as imagens fornecem Node 22 e PostgreSQL 17.

## Arquivos e serviços

| Arquivo/serviço | Responsabilidade |
| --- | --- |
| `Dockerfile` | Build standalone; runner sem root (UID/GID 1001), assets locais e healthcheck HTTP |
| `compose.production.yml` | PostgreSQL → migrations → app saudável → proxy |
| `deploy/Caddyfile` | Domínio, reverse proxy, HTTPS automático e HSTS |
| `.env.production.example` | Modelo sem segredos reais |
| `db` | PostgreSQL 17, rede interna, sem porta publicada no host |
| `migrate` | Execução única de `prisma migrate deploy`; não gera nem altera migrations |
| `app` | Next standalone, somente acessível pelas redes do Compose |
| `proxy` | Caddy, único serviço com portas públicas |

Volumes nomeados: `postgres_data` (banco), `sale_documents` (PDFs privados), `product_images` (fotos), `caddy_data` (certificados) e `caddy_config`. Documentos permanecem em `/app/storage/documents`, fora de `/public`, com entrega pela rota autenticada existente. Imagens permanecem em `/app/storage/product-images`. Os diretórios da imagem pertencem ao UID 1001; se forem substituídos por bind mounts, preparar essa propriedade no host antes de iniciar. Não versionar o conteúdo do storage.

`db`, `app` e `proxy` usam `restart: unless-stopped`; `migrate` usa `restart: "no"`. O banco tem `pg_isready`; o app consulta `/admin/login` a cada 30 segundos. Esse healthcheck verifica a resposta HTTP, não todas as operações de negócio; a saúde do PostgreSQL é independente. O estado `unhealthy` sozinho não reinicia um container: a política de restart atua quando o processo encerra.

## Configuração

No checkout da versão aprovada:

```bash
cp .env.production.example .env.production
chmod 600 .env.production
openssl rand -hex 32
```

Editar `.env.production` com um editor seguro. Colocar o segredo gerado em `POSTGRES_PASSWORD`; não usar o placeholder do exemplo.

| Variável | Valor esperado |
| --- | --- |
| `POSTGRES_USER` | `feiratech` ou outro identificador simples para URL |
| `POSTGRES_DB` | `feiratech` ou outro identificador simples para URL |
| `POSTGRES_PASSWORD` | Segredo hexadecimal aleatório, diferente do ambiente local |
| `APP_DOMAIN` | Subdomínio real, sem protocolo ou caminho |
| `APP_URL` | `https://` seguido exatamente pelo mesmo subdomínio |
| `ACME_EMAIL` | E-mail operacional para certificados |
| `SESSION_COOKIE_SECURE` | `true` |

O Compose monta `DATABASE_URL` usando o host interno `db:5432`. A senha hexadecimal evita caracteres que precisariam de percent-encoding na URL; se usar outro formato, codificar corretamente os componentes. `DATABASE_URL` e os caminhos de storage são fornecidos pelo Compose, sem necessidade de duplicá-los no arquivo. `NODE_ENV=production` vem da imagem e `SESSION_COOKIE_SECURE=true` é imposto pelo serviço app. A aplicação deve ser acessada por HTTPS. Nenhum segredo de sessão adicional foi introduzido; a autenticação existente continua usando suas sessões no banco.

`.env.production` é ignorado por Git e `.dockerignore`. Não copiar `.env` local, dumps, storage ou credenciais fictícias para a imagem. O serviço de seed não faz parte deste Compose e **não deve ser executado em produção**.

## Primeira inicialização planejada

### Alternativa temporária sem domínio: túnel SSH

O arquivo `compose.tunnel.yml` complementa **somente** o Compose de produção. Desativa o proxy por perfil e publica o app exclusivamente em `127.0.0.1:3140` no servidor. Mantém `SESSION_COOKIE_SECURE=true` e define `APP_URL=http://localhost:3140`. Não abrir essa porta no firewall ou no roteador e não vincular a `0.0.0.0`.

O navegador acessa o loopback local e o trecho até o servidor é cifrado por SSH. Chromium/Chrome/Edge permitem cookies Secure na exceção de localhost; Safari pode não aceitar essa exceção. Não desabilitar cookies seguros para contornar isso. Referência: [cookies e localhost, MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies).

Nesse modo, configurar `APP_DOMAIN=localhost`, `APP_URL=http://localhost:3140` e um `ACME_EMAIL` operacional no arquivo protegido; o proxy não será iniciado nem solicitará certificado. Depois de preencher os demais valores de ambiente:

```bash
docker compose --env-file .env.production -f compose.production.yml -f compose.tunnel.yml config --quiet
docker compose --env-file .env.production -f compose.production.yml -f compose.tunnel.yml up -d --build db migrate app
```

No computador do operador, mantendo o terminal aberto:

```bash
ssh -N -L 127.0.0.1:3140:127.0.0.1:3140 -p PORTA_SSH USUARIO@SERVIDOR
```

Abrir **http://localhost:3140**, não o IP público nem o IP interno do servidor. A porta local 3140 deve estar livre; esse endereço também é a origem configurada das Server Actions. Acesso requer credencial SSH além da autenticação da aplicação. Não compartilhar a senha administrativa do servidor entre colaboradores; definir domínio/HTTPS ou acesso individual de rede antes de uma abertura mais ampla.

No servidor, usar sempre os dois arquivos durante essa fase, inclusive em `ps`, `logs`, `restart`, backup e atualização. Se `.env.production` estiver fora do checkout, fornecer seu caminho absoluto em `--env-file`.

Quando houver domínio, verificar primeiro portas 80/443 e serviços existentes. Em servidor compartilhado, integrar ao reverse proxy já existente ou escolher endereços/portas compatíveis antes de ativar o Caddy desta composição; não executar cegamente a versão pública ocupando portas de outros sistemas.

### Domínio com HTTPS público

```bash
docker compose --env-file .env.production -f compose.production.yml config --quiet
docker compose --env-file .env.production -f compose.production.yml up -d --build
docker compose --env-file .env.production -f compose.production.yml ps -a
docker compose --env-file .env.production -f compose.production.yml logs --tail=100 migrate app proxy
```

O `db` deve ficar saudável; `migrate` deve encerrar com código zero após aplicar as oito migrations atuais na ordem; `app` deve ficar saudável; então o proxy inicia. Caddy solicita e renova certificados para o domínio configurado. DNS incorreto, firewall ou portas ocupadas impedem HTTPS. Não publicar a porta 3000 nem 5432 na Internet. O proxy preserva o host e fornece os cabeçalhos de encaminhamento; usar o mesmo domínio em `APP_URL` evita origens divergentes nas Server Actions. Nenhuma API ou rota nova foi criada para a operação.

### Primeiro administrador, somente em banco novo

Não usar o seed demonstrativo. O operador pode criar a primeira conta com os mesmos validadores e hash existentes, sem adicionar um fluxo de autenticação. O procedimento recusa banco que já possua administrador; em migração de ambiente, conservar as contas verificadas existentes.

```bash
read -r -p 'Nome do administrador: ' BOOTSTRAP_NAME
read -r -p 'E-mail do administrador: ' BOOTSTRAP_EMAIL
read -r -s -p 'Senha exclusiva (8 a 128 caracteres): ' BOOTSTRAP_PASSWORD
printf '\n'
export BOOTSTRAP_NAME BOOTSTRAP_EMAIL BOOTSTRAP_PASSWORD
docker compose --env-file .env.production -f compose.production.yml run --rm --no-deps \
  -e BOOTSTRAP_NAME -e BOOTSTRAP_EMAIL -e BOOTSTRAP_PASSWORD \
  migrate node node_modules/tsx/dist/cli.mjs -e '
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "./src/lib/password";
import { emailSchema } from "./src/lib/validation";
import { adminPasswordSchema } from "./src/lib/admin-account-validation";
async function main() {
  const db = new PrismaClient();
  try {
    if (await db.admin.count()) throw new Error("Já existe administrador; bootstrap recusado.");
    const name = (process.env.BOOTSTRAP_NAME || "").trim();
    if (name.length < 2 || name.length > 150) throw new Error("Nome inválido.");
    const email = emailSchema.parse(process.env.BOOTSTRAP_EMAIL);
    const password = adminPasswordSchema.parse(process.env.BOOTSTRAP_PASSWORD);
    await db.admin.create({ data: { name, email, passwordHash: await hashPassword(password), active: true } });
    console.info("Administrador criado.");
  } finally { await db.$disconnect(); }
}
main().catch(() => { console.error("Bootstrap falhou; confira dados e banco."); process.exitCode = 1; });'
unset BOOTSTRAP_NAME BOOTSTRAP_EMAIL BOOTSTRAP_PASSWORD
```

Executar uma única vez, por operador autorizado no servidor, sem shell tracing (`set -x`). O segredo não é escrito no histórico como argumento literal, mas usuários com acesso ao Docker conseguem inspecionar variáveis do container temporário; restringir esse acesso. Configurar a feira em `/admin/configuracoes` após entrar. Colaboradores e pessoas autorizadas seguem os fluxos já existentes.

## Aceite antes de liberar o endereço

Verificar HTTPS válido, login admin/colaborador, cookie Secure, catálogo, foto enviada, autorização de um PDF privado e ausência de acesso anônimo ao documento. Conferir os logs sem divulgar dados pessoais. Registrar o identificador da versão implantada. Executar posteriormente o restart abaixo e confirmar que registros, fotos e PDFs permanecem acessíveis e que novos logins funcionam:

```bash
docker compose --env-file .env.production -f compose.production.yml restart
docker compose --env-file .env.production -f compose.production.yml ps -a
```

Restart não executa novas migrations; isso pertence ao processo de atualização. A revisão visual interativa em desktop, notebook e mobile também deve ser concluída antes da liberação, conforme `IDENTIDADE_VISUAL.md`.

## Backup, atualização e recuperação

Banco e arquivos devem ser copiados em um ponto consistente. Exemplo de backup com curta interrupção de gravações, em diretório protegido do host, com espaço livre e shell Bash:

```bash
mkdir -p backups
chmod 700 backups
umask 077
backup_stamp=$(date -u +%Y%m%dT%H%M%SZ)
docker compose --env-file .env.production -f compose.production.yml stop proxy app
docker compose --env-file .env.production -f compose.production.yml exec -T db \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "backups/$backup_stamp.dump"
docker compose --env-file .env.production -f compose.production.yml run --rm -T --no-deps \
  --entrypoint tar app -C /app/storage -czf - documents product-images > "backups/$backup_stamp-storage.tgz"
docker compose --env-file .env.production -f compose.production.yml up -d app proxy
```

Conferir o código de saída de cada comando e a integridade dos dois arquivos antes de considerar o backup concluído. Se falhar, investigar e retomar os serviços; não prosseguir com atualização. Guardar cópia criptografada fora do servidor, com retenção definida; preservar também `.env.production` em cofre e dados do Caddy para recuperação dos certificados. Não colocar backups na área pública da aplicação.

Para atualizar: obter backup válido, conferir as migrations da nova versão, parar proxy/app, selecionar o commit aprovado, reconstruir `app` e `migrate`, executar `run --rm migrate` e somente após sucesso subir os serviços novamente. O job pode ser explicitamente recriado para a nova versão. Não executar `migrate dev`, `db push`, reset nem `down -v` em produção. Voltar somente a imagem/código não desfaz migrations; rollback exige compatibilidade do schema ou recuperação coordenada do banco **e** storage. Ensaiar restauração em ambiente separado com `pg_restore` compatível com PostgreSQL 17 e arquivos recuperados com UID/GID 1001 antes de confiar no plano de recuperação.

## Validação desta preparação

`docker compose --env-file .env.production.example -f compose.production.yml config --quiet` passou na validação sintática local. Build e smoke da aplicação foram executados fora de containers. Nesta etapa não foram executados build Linux da imagem, inicialização deste Compose, emissão de certificado, bootstrap de administrador nem teste de persistência desses volumes em servidor. Esses itens são verificações planejadas para o deploy autorizado posteriormente.

Referências: [HTTPS automático do Caddy](https://caddyserver.com/docs/quick-starts/https), [ordem de inicialização do Compose](https://docs.docker.com/compose/how-tos/startup-order/), [HEALTHCHECK do Dockerfile](https://docs.docker.com/reference/dockerfile/#healthcheck).
