# Relatório de avaliação — F01: Identidade e Acesso (eval-02)

- **Feature avaliada:** F01 — Identidade e Acesso (`docs/features/F01-identidade-e-acesso/`)
- **Data e hora da avaliação:** 2026-12-10T06:35:57-03:00
- **Commit avaliado:** `e7806e1954b2872bb612f11c6a8d9b4f16fda8b9` (`e7806e1`)
- **Ferramenta:** Claude Code (subagente avaliador com contexto novo)
- **Modelo:** Claude Opus 5.5 (claude-opus-5-5)
- **Veredito geral:** `APPROVED`

## Ambiente e método

- Worktree isolada criada a partir do commit avaliado (`git worktree add --detach ... e7806e1954b2...`), removida no fim (`git worktree remove --force` + `git worktree prune`).
- `COMPOSE_PROJECT_NAME=catraca-aval-f01`. Este commit não tem portas configuráveis; foram usadas as padrão `3000` (web) e `3001` (API). Antes de subir, `lsof -nP -iTCP:3000 -iTCP:3001 -sTCP:LISTEN` não retornou nada (rc=1, portas livres).
- Subida: `./scripts/up.sh` → `up rc=0`, terminando em:
  ```
  [catraca] Ambiente pronto:
    WEB: http://localhost:3000
    API: http://localhost:3001
  ```
- Documentos lidos: `spec.md`, `plan.md`, `contract.md` da F01, `docs/prd.md` (F01-AC-1..4, R13, CF-01..13) e `AGENTS.md`.
- Valores do JWT nos cabeçalhos `set-cookie` foram omitidos neste relatório (`<jwt-omitido>`); o restante das saídas é literal.

---

## F01-C1 — Subida, healthcheck e seed idempotente — **PASS**

**Comandos:**
```sh
docker-compose exec -T api node dist/db/migrate-and-seed.js   # 2x (docker-compose 5.7.1)
docker compose exec -T api node dist/db/migrate-and-seed.js   # 2x
curl -s -i http://localhost:3001/health
curl -s -i http://localhost:3000/health          # via proxy nginx
docker compose exec -T db psql -U catraca -d catraca -c "SELECT id,email,role FROM users ORDER BY id;" \
  -c "SELECT email, count(*) FROM users GROUP BY email HAVING count(*)>1;" -c "SELECT name FROM _migrations;"
```

**Evidência:**
```
docker-compose execucao 1 exit=0
docker-compose execucao 2 exit=0
execucao 1 exit=0
execucao 2 exit=0
HTTP/1.1 200 OK
{"status":"ok"}                       <- API :3001/health
HTTP/1.1 200 OK
{"status":"ok"}                       <- WEB :3000/health (proxy)

      id       |           email            |    role
---------------+----------------------------+-------------
 usr_org_a     | org-a@catraca.local        | organizer
 usr_org_b     | org-b@catraca.local        | organizer
 usr_part_seed | participante@catraca.local | participant
(3 rows)

 email | count
-------+-------
(0 rows)                               <- nenhum e-mail duplicado

     name
---------------
 001_users.sql
(1 row)
```
Depois de 4 execuções extras da seed, `SELECT count(*) FROM users;` → `3`.

**Teste extra (derrubar e subir de novo com o volume preservado):** `./scripts/down.sh` → nenhum container do projeto restante e `curl` em `:3001/health` → `000`; novo `./scripts/up.sh` → `up2 rc=0`, `{"status":"ok"}` e contagem por perfil `organizer|2`, `participant|3` (os 2 participantes extras são os cadastrados no item C3), sem erro de seed.

**Conclusão:** as duas execuções seguidas da seed terminam com exit code 0, sem duplicar usuários (`ON CONFLICT (email) DO NOTHING`, `api/src/db/seed.ts`), e `/health` responde `200 {"status":"ok"}`. Atende F01-AC-1.

---

## F01-C2 — Login com os 3 usuários da seed — **PASS**

**Comando (para cada usuário):**
```sh
curl -s -i -X POST http://localhost:3001/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"<email>","password":"<senha>"}'
```

**Evidência:**
```
== org-a@catraca.local
HTTP/1.1 200 OK
set-cookie: catraca_token=<jwt-omitido>; Path=/; HttpOnly; SameSite=Lax
{"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.local","role":"organizer"}}

== org-b@catraca.local
HTTP/1.1 200 OK
set-cookie: catraca_token=<jwt-omitido>; Path=/; HttpOnly; SameSite=Lax
{"user":{"id":"usr_org_b","name":"Organizador B","email":"org-b@catraca.local","role":"organizer"}}

== participante@catraca.local
HTTP/1.1 200 OK
set-cookie: catraca_token=<jwt-omitido>; Path=/; HttpOnly; SameSite=Lax
{"user":{"id":"usr_part_seed","name":"Participante Seed","email":"participante@catraca.local","role":"participant"}}
```
Mesma chamada pela rota que a web usa (`http://localhost:3000/api/auth/login`, proxy nginx) para o participante: `HTTP/1.1 200 OK` com o mesmo `set-cookie ... HttpOnly; SameSite=Lax`.
Senha errada (`org-a`, senha `errada`): `HTTP/1.1 401 Unauthorized` `{"error":"invalid_credentials"}`.

**Conclusão:** os três usuários da seed entram com `200`, cookie `catraca_token` HTTP-only e `role` correto (`organizer`, `organizer`, `participant`).

---

## F01-C3 — Cadastro de participante e restrição de perfil — **PASS**

**Comandos:**
```sh
curl -s -i -c $JAR -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Participante Aval","email":"aval-f01-1796895430@example.com","password":"senha123"}'
curl -s -i -b $JAR http://localhost:3001/api/auth/me
curl -s -i http://localhost:3001/api/auth/me
curl -s -i http://localhost:3001/api/organizer/ping                  # rota com preHandler requireOrganizer
curl -s -i -b $JAR http://localhost:3001/api/organizer/ping
curl -s -i -b $JAR_ORG_A http://localhost:3001/api/organizer/ping
curl -s -i -H 'Cookie: catraca_token=abc.def.ghi' http://localhost:3001/api/organizer/ping
```

**Evidência:**
```
== register (via web proxy)
HTTP/1.1 201 Created
set-cookie: catraca_token=<jwt-omitido>; Path=/; HttpOnly; SameSite=Lax
{"user":{"id":"usr_31a6f3c9b3ec","name":"Participante Aval","email":"aval-f01-1796895430@example.com","role":"participant"}}

== me com cookie
HTTP/1.1 200 OK
{"user":{"id":"usr_31a6f3c9b3ec","name":"Participante Aval","email":"aval-f01-1796895430@example.com","role":"participant"}}

== me sem cookie
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}

== organizer/ping sem cookie
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}

== organizer/ping participante
HTTP/1.1 403 Forbidden
{"error":"forbidden"}

== organizer/ping org-a
HTTP/1.1 200 OK
{"ok":true,"organizerId":"usr_org_a"}

== cookie forjado
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}
```

**Verificações complementares (spec, F01-AC-2):**
```
== register duplicado
HTTP/1.1 409 Conflict
{"error":"email_already_exists"}

== register tentando role organizer  (corpo com "role":"organizer")
{"user":{"id":"usr_c6affad45208","name":"Y","email":"y-aval-f01-1796895430@example.com","role":"participant"}}

== register invalido  ({"name":"","email":"nao-email","password":"1"})
HTTP/1.1 422 Unprocessable Entity
{"error":"invalid_request"}

== logout (via web proxy)
HTTP/1.1 204 No Content
set-cookie: catraca_token=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax
== me apos logout
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}

== login do novo participante
HTTP/1.1 200 OK
{"user":{"id":"usr_31a6f3c9b3ec",...,"role":"participant"}}
```
No banco (`SELECT email, role FROM users WHERE email LIKE '%aval-f01%';`): as duas contas criadas têm `role = participant`.

**Conclusão:** cadastro retorna `201` com `role: "participant"` (mesmo quando o corpo tenta `role: organizer`), `/me` funciona com o cookie, sem cookie dá `401` e participante em rota `requireOrganizer` dá `403`. Atende F01-AC-2 e a parte de API de F01-AC-3 (R13).

---

## F01-C4 — Chave de parceiro (`X-Api-Key`) — **PASS**

**Comandos:**
```sh
curl -s -i http://localhost:3001/api/partner/ping                                   # sem header
curl -s -i -H 'X-Api-Key: errada' http://localhost:3001/api/partner/ping
curl -s -i -H 'X-Api-Key;' http://localhost:3001/api/partner/ping                   # header vazio
curl -s -i -H 'X-Api-Key: catraca-partner-key-dev-2026' http://localhost:3001/api/partner/ping
curl -s http://localhost:3001/api/partner/ping | od -c
```

**Evidência:**
```
== sem header
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}

== header invalido
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}

== header vazio
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}

== header valido
HTTP/1.1 200 OK
{"ok":true}

== corpo exato sem header (bytes)
0000000    {   "   e   r   r   o   r   "   :   "   u   n   a   u   t   h
0000020    o   r   i   z   e   d   "   }
```
Também coberto pelo teste automatizado `rejeita X-Api-Key ausente ou invalida com 401 unauthorized` em `api/src/__tests__/f01-auth.test.ts` (passou nos gates, abaixo).

**Conclusão:** ausência e chave inválida retornam `401` com corpo exato `{"error":"unauthorized"}`; a chave correta passa. Atende F01-AC-4.

---

## F01-C5 — Shell web e fluxo de login/registro — **PASS**

**Comandos:**
```sh
for p in / /login /register /organizer /my-tickets; do curl -s -o page.html -w '%{http_code} %{content_type}' http://localhost:3000$p; done
curl -s http://localhost:3000/assets/index-BRhkM9Tp.js -o bundle.js
grep -o -F '<texto>' bundle.js | wc -l
```
mais leitura do código de `web/src/App.tsx`, `components/ProtectedRoute.tsx`, `components/Layout.tsx`, `contexts/AuthContext.tsx`, `pages/LoginPage.tsx`, `pages/RegisterPage.tsx`, `web/nginx.conf`.

**Evidência (HTTP):**
```
/              200 text/html | <div id="root"></div> src="/assets/index-BRhkM9Tp.js"
/login         200 text/html | <div id="root"></div> src="/assets/index-BRhkM9Tp.js"
/register      200 text/html | <div id="root"></div> src="/assets/index-BRhkM9Tp.js"
/organizer     200 text/html | <div id="root"></div> src="/assets/index-BRhkM9Tp.js"
/my-tickets    200 text/html | <div id="root"></div> src="/assets/index-BRhkM9Tp.js"
```
**Evidência (bundle servido, contagem de ocorrências):**
```
Acesso restrito                  1
Você não tem permissão           1
Área do organizador              2
Criar conta de participante      1
/api/auth/me                     1
/api/auth/login                  1
/api/auth/register               1
/api/auth/logout                 1
Gestão de eventos                1
Carregando...                    1
```
**Evidência (código):**
- `App.tsx`: rotas `/` (`ShowcasePage`), `/login` (`LoginPage`), `/register` (`RegisterPage`) e `/organizer` envolta em `<ProtectedRoute allowedRole="organizer">`.
- `ProtectedRoute.tsx`: enquanto `loading` mostra `Carregando...`; se `!user || user.role !== allowedRole` mostra só `Acesso restrito` / `Você não tem permissão para acessar esta área.` e não renderiza `children` (o conteúdo `Área do organizador` / `Gestão de eventos` só aparece para `role === 'organizer'`).
- `AuthContext.tsx`: sessão vem de `GET /api/auth/me`; login/cadastro/logout chamam `POST /api/auth/login`, `/api/auth/register`, `/api/auth/logout` (com `credentials: 'include'`), as mesmas rotas exercitadas em C2/C3 pelo proxy `:3000/api/*` (`nginx.conf`: `location /api/ { proxy_pass http://api:3001/api/; }` e fallback SPA `try_files $uri $uri/ /index.html`).
- `Layout.tsx`: link `Área do organizador` só para organizador, `Meus ingressos` só para participante, `Entrar`/`Criar conta` para visitante e botão `Sair` para logado.
- `RegisterPage.tsx` pede Nome, E-mail e Senha (mín. 6) e trata `email_already_exists`; `LoginPage.tsx` redireciona organizador para `/organizer` e participante para `/`.

**Conclusão:** as telas `/login` e `/register` são servidas e montadas pelo bundle, e `/organizer` bloqueia visitante e participante (guarda por `role` no cliente, sem renderizar conteúdo de organizador), com o bloqueio também garantido na API (C3). Atende a parte de interface de F01-AC-2 e F01-AC-3.

---

## Gates

**Comando:** `COMPOSE_PROJECT_NAME=catraca-aval-f01 ./scripts/gates.sh` → `gates rc=0`

```
[gates] 1/4 Construindo imagens de teste e producao...
[gates] 2/4 Validando typecheck e build da Web...
[gates] 3/4 Validando typecheck da API...
[gates] 4/4 Subindo db-test e executando testes automatizados da API...
 ✓ src/__tests__/f01-auth.test.ts (3 tests) 1628ms
   ✓ F01 - Identidade e Acesso > seed e idempotente e permite login dos 3 usuarios  853ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
[gates] Todos os gates passaram.
```

## Itens que falharam

Nenhum. Todos os 5 itens do contrato (F01-C1 a F01-C5) passaram.

## Observações (não reprovam, nenhuma está no contrato)

1. O PRD (seção F01, *Provides*) cita um middleware `requireParticipant` e a proteção da rota web `/my-tickets`; neste commit não há `requireParticipant` (`grep -rn requireParticipant api/src web/src` sem resultado) nem rota `/my-tickets` em `App.tsx` (o link existe no `Layout`, mas a rota renderiza vazio). Precisam existir quando F03 consumir isso.
2. A guarda da spec é descrita para `/organizer/*`, mas só existe a rota `/organizer`; subrotas ainda não existem (ficam para F02).
3. `./scripts/down.sh` faz `down --remove-orphans` sem `-v`: o volume `catraca_pgdata` permanece (comportamento intencional para persistência; os critérios de "derrubar" do enunciado falam de portas e containers, que foram encerrados). A limpeza do volume desta avaliação foi feita à parte.
4. Logout é sem estado (JWT de 7 dias): o cookie é apagado no cliente, mas um token copiado antes continua válido até expirar. Aceitável para o escopo.
5. `AGENTS.md` deste commit diz que os relatórios vão em `evaluations/eval-0N.md` dentro da pasta da feature; este relatório é entregue no caminho definido pela orquestração.

## Critérios cross-feature do PRD que dependem da F01

Não verificáveis neste commit (as features consumidoras ainda não existem); ficam para as avaliações das features seguintes:
- **CF-01 (F01 → F02):** sessão da F01 só opera eventos se for `organizer` dono (R13).
- **CF-02 (F01 → F03):** participante cadastrado pela interface compra na vitrine e vê o ingresso em `Meus ingressos` (depende também da rota `/my-tickets`, ver observação 1).
- **CF-04 (F01 → F04):** `requirePartnerApiKey` bloqueia com `401 unauthorized` as 3 rotas de F04 (o middleware em si foi validado em C4).
- **CF-07 (F01 → F05):** Organizador B não lê painel nem faz check-in de evento do Organizador A (R13).

## Limpeza

- `./scripts/down.sh` com `COMPOSE_PROJECT_NAME=catraca-aval-f01`; volume `catraca-aval-f01_catraca_pgdata` removido com `docker volume rm`; imagens `catraca-aval-f01-*` removidas.
- Conferência final: nenhum container, volume, rede ou imagem com o rótulo/nome `catraca-aval-f01`; nada ouvindo em 3000/3001 (`curl` → `web: 000`, `api: 000`).
- Worktree removida (`git worktree remove --force` + `git worktree prune`); o repositório principal não foi alterado.
